import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import type {
  InheritanceVault,
  InheritanceVaultFactory,
  MockERC20,
  MockRevertingERC20,
} from "../typechain-types";

describe("InheritanceVault & InheritanceVaultFactory", function () {
  const DAY = 86400n;
  const HEARTBEAT = 180n * DAY;
  const GRACE_PERIOD = 30n * DAY;
  const FALLBACK_DELAY = 365n * DAY;
  const FIVE_YEARS = 5n * 365n * DAY;
  const FEE_BPS = 50n; // 0.5%
  const BPS_DENOMINATOR = 10_000n;

  async function deployFixture() {
    const [deployer, owner, alice, bob, carol, fallbackWallet, feeRecipient, stranger] =
      await ethers.getSigners();

    const Factory = await ethers.getContractFactory("InheritanceVaultFactory");
    const factory = (await Factory.deploy(
      feeRecipient.address,
      FEE_BPS
    )) as InheritanceVaultFactory;
    await factory.waitForDeployment();

    const Token = await ethers.getContractFactory("MockERC20");
    const token = (await Token.deploy("Mock USDT", "mUSDT")) as MockERC20;
    await token.waitForDeployment();

    return {
      factory,
      token,
      deployer,
      owner,
      alice,
      bob,
      carol,
      fallbackWallet,
      feeRecipient,
      stranger,
    };
  }

  async function createVaultFromFactory(
    factory: InheritanceVaultFactory,
    owner: Awaited<ReturnType<typeof ethers.getSigner>>,
    fallbackAddress: string,
    beneficiaries: string[],
    percentagesBps: bigint[],
    minApprovals: bigint,
    streamingDuration: bigint,
    nativeDeposit: bigint
  ): Promise<InheritanceVault> {
    const tx = await factory
      .connect(owner)
      .createVault(
        fallbackAddress,
        HEARTBEAT,
        GRACE_PERIOD,
        streamingDuration,
        minApprovals,
        beneficiaries,
        percentagesBps,
        { value: nativeDeposit }
      );
    const receipt = await tx.wait();
    const createdEvent = receipt?.logs
      .map((log) => {
        try {
          return factory.interface.parseLog(log);
        } catch {
          return null;
        }
      })
      .find((parsed) => parsed?.name === "VaultCreated");

    const vaultAddress = createdEvent?.args?.vault as string;
    return (await ethers.getContractAt(
      "InheritanceVault",
      vaultAddress
    )) as InheritanceVault;
  }

  async function getBlockTimestamp(
    txPromise: Promise<import("ethers").ContractTransactionResponse>
  ): Promise<bigint> {
    const tx = await txPromise;
    const receipt = await tx.wait();
    const block = await ethers.provider.getBlock(receipt!.blockNumber);
    return BigInt(block!.timestamp);
  }

  describe("1. Factory & Deployment Validations", function () {
    it("creates isolated vaults and indexes owner & beneficiaries", async function () {
      const { factory, owner, alice, bob, fallbackWallet } = await deployFixture();

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address],
        [6000n, 4000n],
        2n,
        0n,
        ethers.parseEther("1")
      );

      const vaultAddr = await vault.getAddress();
      expect(await factory.totalVaults()).to.equal(1n);
      expect(await factory.getVaultsByOwner(owner.address)).to.deep.equal([vaultAddr]);
      expect(await factory.getVaultsByBeneficiary(alice.address)).to.deep.equal([vaultAddr]);
      expect(await factory.getVaultsByBeneficiary(bob.address)).to.deep.equal([vaultAddr]);
      expect(await vault.owner()).to.equal(owner.address);
      expect(await vault.status()).to.equal(0n); // Active
    });

    it("reverts on invalid configuration inputs", async function () {
      const { factory, owner, alice, bob, fallbackWallet, feeRecipient } =
        await deployFixture();

      // Sum != 10000
      await expect(
        factory
          .connect(owner)
          .createVault(
            fallbackWallet.address,
            HEARTBEAT,
            GRACE_PERIOD,
            0n,
            1n,
            [alice.address, bob.address],
            [5000n, 4000n]
          )
      ).to.be.revertedWithCustomError(
        await ethers.getContractFactory("InheritanceVault"),
        "InvalidPercentageSum"
      );

      // Zero fallback address
      await expect(
        factory
          .connect(owner)
          .createVault(
            ethers.ZeroAddress,
            HEARTBEAT,
            GRACE_PERIOD,
            0n,
            1n,
            [alice.address],
            [10000n]
          )
      ).to.be.revertedWithCustomError(
        await ethers.getContractFactory("InheritanceVault"),
        "InvalidAddress"
      );

      // Duplicate beneficiary
      await expect(
        factory
          .connect(owner)
          .createVault(
            fallbackWallet.address,
            HEARTBEAT,
            GRACE_PERIOD,
            0n,
            1n,
            [alice.address, alice.address],
            [5000n, 5000n]
          )
      ).to.be.revertedWithCustomError(
        await ethers.getContractFactory("InheritanceVault"),
        "DuplicateBeneficiary"
      );

      // Invalid M-of-N threshold (3 > 2)
      await expect(
        factory
          .connect(owner)
          .createVault(
            fallbackWallet.address,
            HEARTBEAT,
            GRACE_PERIOD,
            0n,
            3n,
            [alice.address, bob.address],
            [5000n, 5000n]
          )
      ).to.be.revertedWithCustomError(
        await ethers.getContractFactory("InheritanceVault"),
        "InvalidThreshold"
      );

      // Owner cannot be beneficiary
      await expect(
        factory
          .connect(owner)
          .createVault(
            fallbackWallet.address,
            HEARTBEAT,
            GRACE_PERIOD,
            0n,
            1n,
            [owner.address],
            [10000n]
          )
      ).to.be.revertedWithCustomError(
        await ethers.getContractFactory("InheritanceVault"),
        "InvalidAddress"
      );

      // Fee > MAX_FEE_BPS (50)
      const Factory = await ethers.getContractFactory("InheritanceVaultFactory");
      await expect(
        Factory.deploy(feeRecipient.address, 51n)
      ).to.be.revertedWithCustomError(factory, "InvalidFeeBps");
    });
  });

  describe("2. Happy Path: Heartbeat Ping & GracePeriod Recovery", function () {
    it("resets timer on ping, blocks unauthorized ping, and recovers from GracePeriod", async function () {
      const { factory, owner, alice, bob, fallbackWallet, stranger } =
        await deployFixture();

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address],
        [5000n, 5000n],
        1n,
        0n,
        ethers.parseEther("5")
      );

      // Non-owner ping reverts
      await expect(vault.connect(stranger).ping()).to.be.revertedWithCustomError(
        vault,
        "OnlyOwner"
      );

      // Advance 100 days (still Active)
      await time.increase(100n * DAY);
      expect(await vault.getEffectiveStatus()).to.equal(0n); // Active
      await expect(vault.connect(alice).approveClaim()).to.be.revertedWithCustomError(
        vault,
        "VaultNotClaimable"
      );

      // Owner pings before deadline -> resets timer
      const pingTs = await getBlockTimestamp(vault.connect(owner).ping());
      expect(await vault.lastActiveTimestamp()).to.equal(pingTs);

      // Advance 185 days -> enters GracePeriod (180..210)
      await time.increase(185n * DAY);
      expect(await vault.getEffectiveStatus()).to.equal(1n); // GracePeriod
      await vault.checkAndUpdateStatus();
      expect(await vault.status()).to.equal(1n); // GracePeriod

      // Claims still blocked in GracePeriod
      await expect(vault.connect(alice).approveClaim()).to.be.revertedWithCustomError(
        vault,
        "VaultNotClaimable"
      );
      await expect(
        vault.connect(alice).claim(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(vault, "VaultNotClaimable");

      // Owner pings during GracePeriod -> restores Active!
      await vault.connect(owner).ping();
      expect(await vault.status()).to.equal(0n); // Active
      expect(await vault.timeUntilClaimable()).to.be.closeTo(
        HEARTBEAT + GRACE_PERIOD,
        5n
      );
    });
  });

  describe("3. Time Travel + 2-of-3 Consensus + Lump-Sum Dual Asset", function () {
    it("unlocks after 210 days, enforces 2-of-3 consensus, and pays exact net + 0.5% fee", async function () {
      const { factory, token, owner, alice, bob, carol, fallbackWallet, feeRecipient, stranger } =
        await deployFixture();

      const nativePrincipal = ethers.parseEther("10");
      const tokenPrincipal = ethers.parseUnits("10000", 18);

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address, carol.address],
        [5000n, 3000n, 2000n],
        2n, // 2-of-3 consensus
        0n, // Lump-Sum
        nativePrincipal
      );

      await token.mint(owner.address, tokenPrincipal);
      await token.connect(owner).approve(await vault.getAddress(), tokenPrincipal);
      await vault.connect(owner).depositERC20(await token.getAddress(), tokenPrincipal);

      // Time travel 210 days
      await time.increase(HEARTBEAT + GRACE_PERIOD);
      expect(await vault.getEffectiveStatus()).to.equal(2n); // Claimable

      // Claim before consensus reverts
      await expect(
        vault.connect(alice).claim(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(vault, "ConsensusNotReached");

      // Non-beneficiary cannot approve
      await expect(
        vault.connect(stranger).approveClaim()
      ).to.be.revertedWithCustomError(vault, "OnlyBeneficiary");

      // Alice approves (1/2)
      await vault.connect(alice).approveClaim();
      expect(await vault.approvalCount()).to.equal(1n);

      // Double approve reverts
      await expect(vault.connect(alice).approveClaim()).to.be.revertedWithCustomError(
        vault,
        "AlreadyApproved"
      );

      // Still blocked at 1/2
      await expect(
        vault.connect(alice).claim(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(vault, "ConsensusNotReached");

      // Bob approves (2/2) -> ConsensusReached!
      await expect(vault.connect(bob).approveClaim()).to.emit(
        vault,
        "ConsensusReached"
      );

      const tokenAddr = await token.getAddress();
      const feeBeforeNative = await ethers.provider.getBalance(feeRecipient.address);
      const feeBeforeToken = await token.balanceOf(feeRecipient.address);

      // All 3 beneficiaries claim Native and ERC-20
      const shares = [
        { signer: alice, bps: 5000n },
        { signer: bob, bps: 3000n },
        { signer: carol, bps: 2000n },
      ];

      for (const { signer, bps } of shares) {
        const expectedNativeGross = (nativePrincipal * bps) / BPS_DENOMINATOR;
        const expectedNativeFee = (expectedNativeGross * FEE_BPS) / BPS_DENOMINATOR;
        const expectedNativeNet = expectedNativeGross - expectedNativeFee;

        await expect(vault.connect(signer).claim(ethers.ZeroAddress)).to.changeEtherBalances(
          [vault, signer],
          [-expectedNativeNet, expectedNativeNet]
        );

        const expectedTokenGross = (tokenPrincipal * bps) / BPS_DENOMINATOR;
        const expectedTokenFee = (expectedTokenGross * FEE_BPS) / BPS_DENOMINATOR;
        const expectedTokenNet = expectedTokenGross - expectedTokenFee;

        await vault.connect(signer).claim(tokenAddr);
        expect(await token.balanceOf(signer.address)).to.equal(expectedTokenNet);
      }

      const expectedTotalNativeFee = (nativePrincipal * FEE_BPS) / BPS_DENOMINATOR;
      const expectedTotalTokenFee = (tokenPrincipal * FEE_BPS) / BPS_DENOMINATOR;

      // Fees accrue inside vault and are not pushed during claim
      expect(await ethers.provider.getBalance(feeRecipient.address)).to.equal(feeBeforeNative);
      expect(await token.balanceOf(feeRecipient.address)).to.equal(feeBeforeToken);
      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(
        expectedTotalNativeFee
      );
      expect(await vault.accruedProtocolFees(tokenAddr)).to.equal(expectedTotalTokenFee);
      expect(await vault.status()).to.equal(3n); // Terminated even while fees remain unwithdrawn

      // Fee recipient pulls accrued Native and ERC-20 protocol fees
      await expect(
        vault.connect(feeRecipient).withdrawProtocolFees(ethers.ZeroAddress, feeRecipient.address)
      ).to.changeEtherBalances(
        [vault, feeRecipient],
        [-expectedTotalNativeFee, expectedTotalNativeFee]
      );
      await vault.connect(feeRecipient).withdrawProtocolFees(tokenAddr, feeRecipient.address);

      expect(await token.balanceOf(feeRecipient.address)).to.equal(
        feeBeforeToken + expectedTotalTokenFee
      );
      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(0n);
      expect(await vault.accruedProtocolFees(tokenAddr)).to.equal(0n);
      expect(await ethers.provider.getBalance(await vault.getAddress())).to.equal(0n);
      expect(await token.balanceOf(await vault.getAddress())).to.equal(0n);
      expect(await vault.status()).to.equal(3n); // Terminated
    });
  });

  describe("4. Linear Streaming Math (Month 1, Month 6, Year 5 — Non-Dilution)", function () {
    it("streams accurately per second without diluting subsequent beneficiaries", async function () {
      const { factory, token, owner, alice, bob, fallbackWallet, feeRecipient } =
        await deployFixture();

      const nativePrincipal = ethers.parseEther("100");
      const tokenPrincipal = ethers.parseUnits("100000", 18);

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address],
        [6000n, 4000n],
        2n, // 2-of-2 consensus
        FIVE_YEARS,
        nativePrincipal
      );

      const tokenAddr = await token.getAddress();
      await token.mint(owner.address, tokenPrincipal);
      await token.connect(owner).approve(await vault.getAddress(), tokenPrincipal);
      await vault.connect(owner).depositERC20(tokenAddr, tokenPrincipal);

      // Unlock vault after 210 days
      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.checkAndUpdateStatus();
      const claimStart = await vault.claimStartTime();

      await vault.connect(alice).approveClaim();
      await vault.connect(bob).approveClaim();

      // --- MONTH 1 (30 days): Alice withdraws Native & ERC-20 ---
      await time.increaseTo(claimStart + 30n * DAY);
      const tsAliceM1Native = await getBlockTimestamp(
        vault.connect(alice).streamWithdraw(ethers.ZeroAddress)
      );
      const aliceShareNative = (nativePrincipal * 6000n) / BPS_DENOMINATOR;
      const expectedAliceM1GrossNative =
        (aliceShareNative * (tsAliceM1Native - claimStart)) / FIVE_YEARS;
      expect(await vault.claimedByBeneficiary(alice.address, ethers.ZeroAddress)).to.equal(
        expectedAliceM1GrossNative
      );

      const tsAliceM1Token = await getBlockTimestamp(
        vault.connect(alice).streamWithdraw(tokenAddr)
      );
      const aliceShareToken = (tokenPrincipal * 6000n) / BPS_DENOMINATOR;
      const expectedAliceM1GrossToken =
        (aliceShareToken * (tsAliceM1Token - claimStart)) / FIVE_YEARS;
      expect(await vault.claimedByBeneficiary(alice.address, tokenAddr)).to.equal(
        expectedAliceM1GrossToken
      );

      // --- MONTH 6 (180 days): Bob withdraws for the FIRST time (must get full 40% share, NOT diluted) ---
      await time.increaseTo(claimStart + 180n * DAY);
      const tsBobM6Native = await getBlockTimestamp(
        vault.connect(bob).streamWithdraw(ethers.ZeroAddress)
      );
      const bobShareNative = (nativePrincipal * 4000n) / BPS_DENOMINATOR;
      const expectedBobM6GrossNative =
        (bobShareNative * (tsBobM6Native - claimStart)) / FIVE_YEARS;
      expect(await vault.claimedByBeneficiary(bob.address, ethers.ZeroAddress)).to.equal(
        expectedBobM6GrossNative
      );

      const tsBobM6Token = await getBlockTimestamp(
        vault.connect(bob).streamWithdraw(tokenAddr)
      );
      const bobShareToken = (tokenPrincipal * 4000n) / BPS_DENOMINATOR;
      const expectedBobM6GrossToken =
        (bobShareToken * (tsBobM6Token - claimStart)) / FIVE_YEARS;
      expect(await vault.claimedByBeneficiary(bob.address, tokenAddr)).to.equal(
        expectedBobM6GrossToken
      );

      // Alice withdraws her Month 6 delta
      const aliceTokenBeforeM6 = await token.balanceOf(alice.address);
      const tsAliceM6Token = await getBlockTimestamp(
        vault.connect(alice).streamWithdraw(tokenAddr)
      );
      const expectedAliceM6VestedToken =
        (aliceShareToken * (tsAliceM6Token - claimStart)) / FIVE_YEARS;
      const aliceM6DeltaToken = expectedAliceM6VestedToken - expectedAliceM1GrossToken;
      const aliceM6FeeToken =
        (aliceM6DeltaToken * FEE_BPS + BPS_DENOMINATOR - 1n) / BPS_DENOMINATOR;
      const aliceM6NetToken = aliceM6DeltaToken - aliceM6FeeToken;
      expect((await token.balanceOf(alice.address)) - aliceTokenBeforeM6).to.equal(
        aliceM6NetToken
      );

      // --- YEAR 5 (1825 days): Both withdraw 100% remainder ---
      await time.increaseTo(claimStart + FIVE_YEARS);
      await vault.connect(alice).streamWithdraw(ethers.ZeroAddress);
      await vault.connect(alice).streamWithdraw(tokenAddr);
      await vault.connect(bob).streamWithdraw(ethers.ZeroAddress);
      await vault.connect(bob).streamWithdraw(tokenAddr);

      const accruedNativeFee = await vault.accruedProtocolFees(ethers.ZeroAddress);
      const accruedTokenFee = await vault.accruedProtocolFees(tokenAddr);
      expect(await ethers.provider.getBalance(await vault.getAddress())).to.equal(
        accruedNativeFee
      );
      expect(await token.balanceOf(await vault.getAddress())).to.equal(accruedTokenFee);
      expect(await vault.status()).to.equal(3n); // Terminated even while fees remain unwithdrawn

      await expect(
        vault.connect(feeRecipient).withdrawProtocolFees(ethers.ZeroAddress, feeRecipient.address)
      ).to.changeEtherBalances(
        [vault, feeRecipient],
        [-accruedNativeFee, accruedNativeFee]
      );
      await vault.connect(feeRecipient).withdrawProtocolFees(tokenAddr, feeRecipient.address);

      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(0n);
      expect(await vault.accruedProtocolFees(tokenAddr)).to.equal(0n);
      expect(await ethers.provider.getBalance(await vault.getAddress())).to.equal(0n);
      expect(await token.balanceOf(await vault.getAddress())).to.equal(0n);

      expect(await vault.claimedByBeneficiary(alice.address, ethers.ZeroAddress)).to.equal(
        aliceShareNative
      );
      expect(await vault.claimedByBeneficiary(bob.address, ethers.ZeroAddress)).to.equal(
        bobShareNative
      );
      expect(await vault.claimedByBeneficiary(alice.address, tokenAddr)).to.equal(
        aliceShareToken
      );
      expect(await vault.claimedByBeneficiary(bob.address, tokenAddr)).to.equal(
        bobShareToken
      );

      const aliceTokenBal = await token.balanceOf(alice.address);
      const bobTokenBal = await token.balanceOf(bob.address);
      const feeTokenBal = await token.balanceOf(feeRecipient.address);

      // Exact conservation of 100% principal with zero lost wei
      expect(aliceTokenBal + bobTokenBal + feeTokenBal).to.equal(tokenPrincipal);
      // Individual partial fees across 3 stream withdrawals can round up by <= 1 wei per claim
      expect(aliceTokenBal).to.be.closeTo(
        aliceShareToken - (aliceShareToken * FEE_BPS) / BPS_DENOMINATOR,
        3n
      );
      expect(bobTokenBal).to.be.closeTo(
        bobShareToken - (bobShareToken * FEE_BPS) / BPS_DENOMINATOR,
        3n
      );
      expect(feeTokenBal).to.be.closeTo(
        (tokenPrincipal * FEE_BPS) / BPS_DENOMINATOR,
        5n
      );
      expect(await vault.status()).to.equal(3n); // Terminated
    });
  });

  describe("5. Emergency Revoke (Scenario A & Scenario B)", function () {
    it("Scenario A: owner revokes before any claim with 0% fee and locks out beneficiaries", async function () {
      const { factory, token, owner, alice, fallbackWallet } = await deployFixture();

      const nativePrincipal = ethers.parseEther("5");
      const tokenPrincipal = ethers.parseUnits("2500", 18);
      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address],
        [10000n],
        1n,
        0n,
        nativePrincipal
      );

      const tokenAddr = await token.getAddress();
      await token.mint(owner.address, tokenPrincipal);
      await token.connect(owner).approve(await vault.getAddress(), tokenPrincipal);
      await vault.connect(owner).depositERC20(tokenAddr, tokenPrincipal);

      // Advance past deadline into Claimable
      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.checkAndUpdateStatus();

      // Owner executes emergency veto before anyone claims
      await expect(vault.connect(owner).emergencyRevoke()).to.changeEtherBalances(
        [vault, owner],
        [-nativePrincipal, nativePrincipal]
      );

      expect(await token.balanceOf(owner.address)).to.equal(tokenPrincipal);
      expect(await ethers.provider.getBalance(await vault.getAddress())).to.equal(0n);
      expect(await token.balanceOf(await vault.getAddress())).to.equal(0n);
      expect(await vault.status()).to.equal(3n); // Terminated

      // Beneficiaries rejected
      await expect(vault.connect(alice).approveClaim()).to.be.revertedWithCustomError(
        vault,
        "VaultNotClaimable"
      );
      await expect(
        vault.connect(alice).claim(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(vault, "VaultNotClaimable");
    });

    it("Scenario B: owner halts mid-stream after Month 1 claim and sweeps 100% remaining assets", async function () {
      const { factory, token, owner, alice, bob, fallbackWallet } = await deployFixture();

      const nativePrincipal = ethers.parseEther("12");
      const tokenPrincipal = ethers.parseUnits("12000", 18);
      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address],
        [5000n, 5000n],
        1n,
        FIVE_YEARS,
        nativePrincipal
      );

      const tokenAddr = await token.getAddress();
      await token.mint(owner.address, tokenPrincipal);
      await token.connect(owner).approve(await vault.getAddress(), tokenPrincipal);
      await vault.connect(owner).depositERC20(tokenAddr, tokenPrincipal);

      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.checkAndUpdateStatus();
      const claimStart = await vault.claimStartTime();

      await vault.connect(alice).approveClaim();

      // Month 1 claim by Alice
      await time.increaseTo(claimStart + 30n * DAY);
      await vault.connect(alice).streamWithdraw(ethers.ZeroAddress);
      await vault.connect(alice).streamWithdraw(tokenAddr);

      const vaultAddr = await vault.getAddress();
      const accruedNativeFee = await vault.accruedProtocolFees(ethers.ZeroAddress);
      const accruedTokenFee = await vault.accruedProtocolFees(tokenAddr);
      const remainingNative = (await ethers.provider.getBalance(vaultAddr)) - accruedNativeFee;
      const remainingToken = (await token.balanceOf(vaultAddr)) - accruedTokenFee;
      expect(remainingNative).to.be.gt(0n);
      expect(remainingToken).to.be.gt(0n);

      // Owner wakes up and vetoes mid-stream!
      await expect(vault.connect(owner).emergencyRevoke()).to.changeEtherBalances(
        [vault, owner],
        [-remainingNative, remainingNative]
      );
      expect(await token.balanceOf(owner.address)).to.equal(remainingToken);
      expect(await ethers.provider.getBalance(vaultAddr)).to.equal(accruedNativeFee);
      expect(await token.balanceOf(vaultAddr)).to.equal(accruedTokenFee);
      expect(await vault.status()).to.equal(3n); // Terminated
      expect(await vault.consensusReachedAt()).to.equal(0n);

      // Bob is rejected on subsequent withdrawal
      await expect(
        vault.connect(bob).streamWithdraw(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(vault, "VaultNotClaimable");
    });
  });

  describe("6. Fallback Wallet Safeguard (365-Day Deadlock Rescue)", function () {
    it("allows fallbackWallet to rescue deadlocked assets only after FALLBACK_DELAY", async function () {
      const { factory, token, owner, alice, bob, fallbackWallet, feeRecipient, stranger } =
        await deployFixture();

      const nativePrincipal = ethers.parseEther("4");
      const tokenPrincipal = ethers.parseUnits("4000", 18);
      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address],
        [5000n, 5000n],
        2n, // consensus needed, never reached
        0n,
        nativePrincipal
      );

      const tokenAddr = await token.getAddress();
      await token.mint(owner.address, tokenPrincipal);
      await token.connect(owner).approve(await vault.getAddress(), tokenPrincipal);
      await vault.connect(owner).depositERC20(tokenAddr, tokenPrincipal);

      // Enter Claimable, no approvals cast
      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.checkAndUpdateStatus();

      // Calling fallback before 365 days reverts
      await expect(
        vault.connect(fallbackWallet).claimFallback(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(vault, "FallbackDelayNotElapsed");

      // Advance 365 days
      await time.increase(FALLBACK_DELAY);

      // Non-fallback caller reverts
      await expect(
        vault.connect(stranger).claimFallback(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(vault, "OnlyFallbackWallet");

      // Fallback rescues Native & ERC-20 minus 0.5% fee
      const nativeFee = (nativePrincipal * FEE_BPS) / BPS_DENOMINATOR;
      const nativeNet = nativePrincipal - nativeFee;

      await expect(
        vault.connect(fallbackWallet).claimFallback(ethers.ZeroAddress)
      ).to.changeEtherBalances(
        [vault, fallbackWallet],
        [-nativeNet, nativeNet]
      );

      const tokenFee = (tokenPrincipal * FEE_BPS) / BPS_DENOMINATOR;
      const tokenNet = tokenPrincipal - tokenFee;
      await vault.connect(fallbackWallet).claimFallback(tokenAddr);

      expect(await token.balanceOf(fallbackWallet.address)).to.equal(tokenNet);
      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(nativeFee);
      expect(await vault.accruedProtocolFees(tokenAddr)).to.equal(tokenFee);
      expect(await vault.status()).to.equal(3n); // Terminated

      // Fee recipient pulls accrued protocol fees
      await expect(
        vault.connect(feeRecipient).withdrawProtocolFees(ethers.ZeroAddress, feeRecipient.address)
      ).to.changeEtherBalances(
        [vault, feeRecipient],
        [-nativeFee, nativeFee]
      );
      await vault.connect(feeRecipient).withdrawProtocolFees(tokenAddr, feeRecipient.address);

      expect(await token.balanceOf(feeRecipient.address)).to.equal(tokenFee);
      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(0n);
      expect(await vault.accruedProtocolFees(tokenAddr)).to.equal(0n);
      expect(await ethers.provider.getBalance(await vault.getAddress())).to.equal(0n);
      expect(await token.balanceOf(await vault.getAddress())).to.equal(0n);
    });
  });

  describe("7. Security Regression: Finding #1 (depositERC20 & emergencyRevoke DoS)", function () {
    it("1a: reverts when non-owner (stranger) calls depositERC20", async function () {
      const { factory, token, owner, alice, fallbackWallet, stranger } =
        await deployFixture();

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address],
        [10000n],
        1n,
        0n,
        0n
      );

      const amount = ethers.parseUnits("100", 18);
      const tokenAddr = await token.getAddress();
      await token.mint(stranger.address, amount);
      await token.connect(stranger).approve(await vault.getAddress(), amount);

      await expect(
        vault.connect(stranger).depositERC20(tokenAddr, amount)
      ).to.be.revertedWithCustomError(vault, "OnlyOwner");

      expect(await vault.isTokenTracked(tokenAddr)).to.equal(false);
      expect(await vault.getTrackedTokens()).to.deep.equal([]);
    });

    it("1b: caps tracked ERC-20 tokens at MAX_TRACKED_TOKENS (20) and reverts on 21st distinct token", async function () {
      const { factory, owner, alice, fallbackWallet } = await deployFixture();

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address],
        [10000n],
        1n,
        0n,
        0n
      );
      const vaultAddr = await vault.getAddress();

      const MAX_TRACKED_TOKENS = 20;
      const MockERC20Factory = await ethers.getContractFactory("MockERC20");
      let firstToken!: MockERC20;

      for (let i = 0; i < MAX_TRACKED_TOKENS; i++) {
        const t = (await MockERC20Factory.deploy(
          `Token ${i}`,
          `TK${i}`
        )) as MockERC20;
        await t.waitForDeployment();
        if (i === 0) firstToken = t;

        await t.mint(owner.address, 1000n);
        await t.connect(owner).approve(vaultAddr, 1000n);
        await vault.connect(owner).depositERC20(await t.getAddress(), 100n);
      }

      expect((await vault.getTrackedTokens()).length).to.equal(MAX_TRACKED_TOKENS);

      // Re-depositing an already tracked token must still succeed at capacity
      await vault
        .connect(owner)
        .depositERC20(await firstToken.getAddress(), 50n);
      expect((await vault.getTrackedTokens()).length).to.equal(MAX_TRACKED_TOKENS);

      // 21st distinct token must revert with TooManyTrackedTokens
      const token21 = (await MockERC20Factory.deploy("Token 21", "TK21")) as MockERC20;
      await token21.waitForDeployment();
      await token21.mint(owner.address, 1000n);
      await token21.connect(owner).approve(vaultAddr, 1000n);

      await expect(
        vault.connect(owner).depositERC20(await token21.getAddress(), 100n)
      ).to.be.revertedWithCustomError(vault, "TooManyTrackedTokens");
      expect((await vault.getTrackedTokens()).length).to.equal(MAX_TRACKED_TOKENS);
    });

    it("1c: succeeds emergencyRevoke when a tracked ERC-20 blocks transfer(), emits TokenSweepFailed, and allows later rescue via emergencyRevokeToken", async function () {
      const { factory, token, owner, alice, fallbackWallet } =
        await deployFixture();

      const BadTokenFactory = await ethers.getContractFactory("MockRevertingERC20");
      const badToken = (await BadTokenFactory.deploy(
        "Mock Reverting Token",
        "mREV"
      )) as MockRevertingERC20;
      await badToken.waitForDeployment();

      const nativePrincipal = ethers.parseEther("3");
      const healthyAmount = ethers.parseUnits("500", 18);
      const badAmount = ethers.parseUnits("1000", 18);

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address],
        [10000n],
        1n,
        0n,
        nativePrincipal
      );
      const vaultAddr = await vault.getAddress();
      const healthyTokenAddr = await token.getAddress();
      const badTokenAddr = await badToken.getAddress();

      await token.mint(owner.address, healthyAmount);
      await token.connect(owner).approve(vaultAddr, healthyAmount);
      await vault.connect(owner).depositERC20(healthyTokenAddr, healthyAmount);

      await badToken.mint(owner.address, badAmount);
      await badToken.connect(owner).approve(vaultAddr, badAmount);
      await vault.connect(owner).depositERC20(badTokenAddr, badAmount);

      // Simulate token pause / blacklist blocking outgoing transfer()
      await badToken.setRevertOnTransfer(true);

      const revokeTx = await vault.connect(owner).emergencyRevoke();
      await expect(revokeTx)
        .to.emit(vault, "TokenSweepFailed")
        .withArgs(badTokenAddr, badAmount);
      await expect(revokeTx).to.changeEtherBalances(
        [vault, owner],
        [-nativePrincipal, nativePrincipal]
      );

      expect(await token.balanceOf(owner.address)).to.equal(healthyAmount);
      expect(await token.balanceOf(vaultAddr)).to.equal(0n);

      expect(await badToken.balanceOf(vaultAddr)).to.equal(badAmount);
      expect(await badToken.balanceOf(owner.address)).to.equal(0n);
      expect(await vault.status()).to.equal(3n); // Terminated

      // Unblock badToken and rescue via emergencyRevokeToken
      await badToken.setRevertOnTransfer(false);
      await vault.connect(owner).emergencyRevokeToken(badTokenAddr);
      expect(await badToken.balanceOf(owner.address)).to.equal(badAmount);
      expect(await badToken.balanceOf(vaultAddr)).to.equal(0n);
    });
  });

  describe("8. Security Regression: Finding #2 (Pull-Payment Protocol Fees)", function () {
    it("2a: allows beneficiary claim(ZeroAddress) and claim(token) when protocolFeeRecipient rejects ETH, accrues 0.5% fee, and marks Terminated", async function () {
      const { token, owner, alice, fallbackWallet } = await deployFixture();

      const RevertingRecipientFactory = await ethers.getContractFactory(
        "MockRevertingRecipient"
      );
      const revertingRecipient = await RevertingRecipientFactory.deploy();
      await revertingRecipient.waitForDeployment();
      const revertingRecipientAddr = await revertingRecipient.getAddress();

      const Factory = await ethers.getContractFactory("InheritanceVaultFactory");
      const revertingFeeFactory = (await Factory.deploy(
        revertingRecipientAddr,
        FEE_BPS
      )) as InheritanceVaultFactory;
      await revertingFeeFactory.waitForDeployment();

      const nativePrincipal = ethers.parseEther("10");
      const tokenPrincipal = ethers.parseUnits("10000", 18);

      const vault = await createVaultFromFactory(
        revertingFeeFactory,
        owner,
        fallbackWallet.address,
        [alice.address],
        [10000n],
        1n,
        0n,
        nativePrincipal
      );
      const vaultAddr = await vault.getAddress();
      const tokenAddr = await token.getAddress();

      await token.mint(owner.address, tokenPrincipal);
      await token.connect(owner).approve(vaultAddr, tokenPrincipal);
      await vault.connect(owner).depositERC20(tokenAddr, tokenPrincipal);

      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.connect(alice).approveClaim();

      const expectedNativeFee = (nativePrincipal * FEE_BPS) / BPS_DENOMINATOR;
      const expectedNativeNet = nativePrincipal - expectedNativeFee;
      const expectedTokenFee = (tokenPrincipal * FEE_BPS) / BPS_DENOMINATOR;
      const expectedTokenNet = tokenPrincipal - expectedTokenFee;

      await expect(vault.connect(alice).claim(ethers.ZeroAddress)).to.changeEtherBalances(
        [vault, alice],
        [-expectedNativeNet, expectedNativeNet]
      );

      await vault.connect(alice).claim(tokenAddr);
      expect(await token.balanceOf(alice.address)).to.equal(expectedTokenNet);

      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(
        expectedNativeFee
      );
      expect(await vault.accruedProtocolFees(tokenAddr)).to.equal(
        expectedTokenFee
      );
      expect(await ethers.provider.getBalance(vaultAddr)).to.equal(expectedNativeFee);
      expect(await token.balanceOf(vaultAddr)).to.equal(expectedTokenFee);
      expect(await vault.status()).to.equal(3n); // Terminated even while protocol fees remain unwithdrawn
    });

    it("2b: lets MockRevertingRecipient pull accrued ETH and ERC-20 fees to alternateEOA even after Terminated, resets accruedProtocolFees, and blocks unauthorized callers", async function () {
      const { token, owner, alice, carol, fallbackWallet, stranger } =
        await deployFixture();

      const RevertingRecipientFactory = await ethers.getContractFactory(
        "MockRevertingRecipient"
      );
      const revertingRecipient = await RevertingRecipientFactory.deploy();
      await revertingRecipient.waitForDeployment();
      const revertingRecipientAddr = await revertingRecipient.getAddress();

      const Factory = await ethers.getContractFactory("InheritanceVaultFactory");
      const revertingFeeFactory = (await Factory.deploy(
        revertingRecipientAddr,
        FEE_BPS
      )) as InheritanceVaultFactory;
      await revertingFeeFactory.waitForDeployment();

      const nativePrincipal = ethers.parseEther("10");
      const tokenPrincipal = ethers.parseUnits("10000", 18);

      const vault = await createVaultFromFactory(
        revertingFeeFactory,
        owner,
        fallbackWallet.address,
        [alice.address],
        [10000n],
        1n,
        0n,
        nativePrincipal
      );
      const vaultAddr = await vault.getAddress();
      const tokenAddr = await token.getAddress();

      await token.mint(owner.address, tokenPrincipal);
      await token.connect(owner).approve(vaultAddr, tokenPrincipal);
      await vault.connect(owner).depositERC20(tokenAddr, tokenPrincipal);

      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.connect(alice).approveClaim();

      // Claim 100% principal -> status transitions to Terminated
      await vault.connect(alice).claim(ethers.ZeroAddress);
      await vault.connect(alice).claim(tokenAddr);
      expect(await vault.status()).to.equal(3n); // Terminated

      const expectedNativeFee = (nativePrincipal * FEE_BPS) / BPS_DENOMINATOR;
      const expectedTokenFee = (tokenPrincipal * FEE_BPS) / BPS_DENOMINATOR;
      const alternateEOA = carol;

      // Unauthorized callers revert with OnlyProtocolFeeRecipient
      await expect(
        vault
          .connect(stranger)
          .withdrawProtocolFees(ethers.ZeroAddress, stranger.address)
      ).to.be.revertedWithCustomError(vault, "OnlyProtocolFeeRecipient");
      await expect(
        vault
          .connect(owner)
          .withdrawProtocolFees(tokenAddr, owner.address)
      ).to.be.revertedWithCustomError(vault, "OnlyProtocolFeeRecipient");

      // MockRevertingRecipient pulls fees to alternateEOA even after Terminated
      const nativePullTx = await revertingRecipient.withdrawFees(
        vaultAddr,
        ethers.ZeroAddress,
        alternateEOA.address
      );
      await expect(nativePullTx).to.changeEtherBalances(
        [vault, alternateEOA],
        [-expectedNativeFee, expectedNativeFee]
      );
      await expect(nativePullTx)
        .to.emit(vault, "ProtocolFeesWithdrawn")
        .withArgs(
          revertingRecipientAddr,
          alternateEOA.address,
          ethers.ZeroAddress,
          expectedNativeFee
        );

      await expect(
        revertingRecipient.withdrawFees(vaultAddr, tokenAddr, alternateEOA.address)
      )
        .to.emit(vault, "ProtocolFeesWithdrawn")
        .withArgs(
          revertingRecipientAddr,
          alternateEOA.address,
          tokenAddr,
          expectedTokenFee
        );

      expect(await token.balanceOf(alternateEOA.address)).to.equal(expectedTokenFee);
      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(0n);
      expect(await vault.accruedProtocolFees(tokenAddr)).to.equal(0n);
      expect(await ethers.provider.getBalance(vaultAddr)).to.equal(0n);
      expect(await token.balanceOf(vaultAddr)).to.equal(0n);

      // Edge guards: NothingToClaim when 0 accrued, InvalidAddress when to == address(0)
      await expect(
        revertingRecipient.withdrawFees(vaultAddr, ethers.ZeroAddress, alternateEOA.address)
      ).to.be.revertedWithCustomError(vault, "NothingToClaim");
      await expect(
        revertingRecipient.withdrawFees(vaultAddr, ethers.ZeroAddress, ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(vault, "InvalidAddress");
    });

    it("2c: preserves accrued Month 1 protocol fees during streaming emergencyRevoke and lets protocolFeeRecipient pull them afterwards", async function () {
      const { factory, token, owner, alice, bob, fallbackWallet, feeRecipient } =
        await deployFixture();

      const nativePrincipal = ethers.parseEther("12");
      const tokenPrincipal = ethers.parseUnits("12000", 18);

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address],
        [5000n, 5000n],
        1n,
        FIVE_YEARS,
        nativePrincipal
      );
      const vaultAddr = await vault.getAddress();
      const tokenAddr = await token.getAddress();

      await token.mint(owner.address, tokenPrincipal);
      await token.connect(owner).approve(vaultAddr, tokenPrincipal);
      await vault.connect(owner).depositERC20(tokenAddr, tokenPrincipal);

      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.checkAndUpdateStatus();
      const claimStart = await vault.claimStartTime();
      await vault.connect(alice).approveClaim();

      // Month 1 withdrawal by Alice accrues fees inside vault without pushing to feeRecipient
      await time.increaseTo(claimStart + 30n * DAY);
      const feeBeforeNative = await ethers.provider.getBalance(feeRecipient.address);
      const feeBeforeToken = await token.balanceOf(feeRecipient.address);

      await vault.connect(alice).streamWithdraw(ethers.ZeroAddress);
      await vault.connect(alice).streamWithdraw(tokenAddr);

      const aliceGrossNative = await vault.claimedByBeneficiary(
        alice.address,
        ethers.ZeroAddress
      );
      const aliceGrossToken = await vault.claimedByBeneficiary(alice.address, tokenAddr);
      const expectedNativeFee =
        (aliceGrossNative * FEE_BPS + BPS_DENOMINATOR - 1n) / BPS_DENOMINATOR;
      const expectedTokenFee =
        (aliceGrossToken * FEE_BPS + BPS_DENOMINATOR - 1n) / BPS_DENOMINATOR;

      expect(await ethers.provider.getBalance(feeRecipient.address)).to.equal(feeBeforeNative);
      expect(await token.balanceOf(feeRecipient.address)).to.equal(feeBeforeToken);
      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(
        expectedNativeFee
      );
      expect(await vault.accruedProtocolFees(tokenAddr)).to.equal(
        expectedTokenFee
      );

      // Owner executes emergencyRevoke(): sweeps ONLY remaining principal (_availableBalance), NOT accrued fees
      const expectedOwnerNative = nativePrincipal - aliceGrossNative;
      const expectedOwnerToken = tokenPrincipal - aliceGrossToken;

      await expect(vault.connect(owner).emergencyRevoke()).to.changeEtherBalances(
        [vault, owner],
        [-expectedOwnerNative, expectedOwnerNative]
      );
      expect(await token.balanceOf(owner.address)).to.equal(expectedOwnerToken);
      expect(await vault.status()).to.equal(3n); // Terminated

      // Accrued Month 1 fees remain intact in the vault
      expect(await ethers.provider.getBalance(vaultAddr)).to.equal(expectedNativeFee);
      expect(await token.balanceOf(vaultAddr)).to.equal(expectedTokenFee);
      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(
        expectedNativeFee
      );
      expect(await vault.accruedProtocolFees(tokenAddr)).to.equal(
        expectedTokenFee
      );

      // protocolFeeRecipient pulls earned Month 1 fees afterwards
      await expect(
        vault
          .connect(feeRecipient)
          .withdrawProtocolFees(ethers.ZeroAddress, feeRecipient.address)
      ).to.changeEtherBalances(
        [vault, feeRecipient],
        [-expectedNativeFee, expectedNativeFee]
      );
      await vault
        .connect(feeRecipient)
        .withdrawProtocolFees(tokenAddr, feeRecipient.address);

      expect(await token.balanceOf(feeRecipient.address)).to.equal(
        feeBeforeToken + expectedTokenFee
      );
      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(0n);
      expect(await vault.accruedProtocolFees(tokenAddr)).to.equal(0n);
      expect(await ethers.provider.getBalance(vaultAddr)).to.equal(0n);
      expect(await token.balanceOf(vaultAddr)).to.equal(0n);
    });
  });

  describe("9. Security Regression: HIGH-1 (Deterministic claimStartTime Anchoring)", function () {
    it("HIGH-1a: allows fallbackWallet to claimFallback on the very first call after HEARTBEAT + GRACE_PERIOD + FALLBACK_DELAY without prior checkAndUpdateStatus()", async function () {
      const { factory, owner, alice, bob, fallbackWallet } = await deployFixture();

      const nativePrincipal = ethers.parseEther("4");
      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address],
        [5000n, 5000n],
        2n,
        0n,
        nativePrincipal
      );

      const lastActive = await vault.lastActiveTimestamp();
      const expectedClaimStart = lastActive + HEARTBEAT + GRACE_PERIOD;

      // Advance past heartbeat + grace + fallback delay WITHOUT calling checkAndUpdateStatus() first
      await time.increase(HEARTBEAT + GRACE_PERIOD + FALLBACK_DELAY);
      expect(await vault.status()).to.equal(0n); // Still Active in storage before poke

      const expectedFee = (nativePrincipal * FEE_BPS + BPS_DENOMINATOR - 1n) / BPS_DENOMINATOR;
      const expectedNet = nativePrincipal - expectedFee;

      // Must succeed on the very first call (must NOT revert FallbackDelayNotElapsed)
      await expect(
        vault.connect(fallbackWallet).claimFallback(ethers.ZeroAddress)
      ).to.changeEtherBalances([vault, fallbackWallet], [-expectedNet, expectedNet]);

      expect(await vault.claimStartTime()).to.equal(expectedClaimStart);
      expect(await vault.status()).to.equal(3n); // Terminated
    });

    it("HIGH-1b: returns > 0 vested claimable amount on streaming vault after HEARTBEAT + GRACE_PERIOD + 30 days without prior checkAndUpdateStatus()", async function () {
      const { factory, owner, alice, bob, fallbackWallet } = await deployFixture();

      const nativePrincipal = ethers.parseEther("100");
      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address],
        [6000n, 4000n],
        2n,
        FIVE_YEARS,
        nativePrincipal
      );

      const lastActive = await vault.lastActiveTimestamp();
      const expectedClaimStart = lastActive + HEARTBEAT + GRACE_PERIOD;

      // Advance HEARTBEAT + GRACE_PERIOD + 30 days WITHOUT calling checkAndUpdateStatus()
      await time.increase(HEARTBEAT + GRACE_PERIOD + 30n * DAY);
      expect(await vault.status()).to.equal(0n); // Storage still Active
      expect(await vault.getEffectiveStatus()).to.equal(2n); // Effectively Claimable

      const latestBlock = await ethers.provider.getBlock("latest");
      const elapsed = BigInt(latestBlock!.timestamp) - expectedClaimStart;
      const aliceShare = (nativePrincipal * 6000n) / BPS_DENOMINATOR;
      const expectedGross = (aliceShare * elapsed) / FIVE_YEARS;

      const [grossAmount, feeAmount, netAmount] = await vault.getClaimableAmount(
        alice.address,
        ethers.ZeroAddress
      );

      expect(grossAmount).to.be.gt(0n);
      expect(grossAmount).to.equal(expectedGross);
      expect(feeAmount + netAmount).to.equal(grossAmount);
    });
  });

  describe("10. Security Regression: HIGH-2 (Prevent Late approveClaim Front-Running claimFallback)", function () {
    it("HIGH-2a: does not extend fallback unlock by +streamingDuration when consensus is reached at or after baseFallbackUnlock", async function () {
      const { factory, owner, alice, bob, fallbackWallet } = await deployFixture();

      const nativePrincipal = ethers.parseEther("10");
      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address],
        [6000n, 4000n],
        2n,
        FIVE_YEARS,
        nativePrincipal
      );

      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.checkAndUpdateStatus();
      const claimStart = await vault.claimStartTime();
      const baseFallbackUnlock = claimStart + FALLBACK_DELAY;

      // Advance to claimStart + FALLBACK_DELAY with 0 approvals
      await time.increaseTo(baseFallbackUnlock);
      expect(await vault.approvalCount()).to.equal(0n);

      // Beneficiaries reach consensus AT/AFTER baseFallbackUnlock (attempting to grief fallback by +5 years)
      await vault.connect(alice).approveClaim();
      await vault.connect(bob).approveClaim();
      expect(await vault.approvalCount()).to.equal(2n);
      expect(await vault.consensusReachedAt()).to.be.gte(baseFallbackUnlock);

      const expectedFee = (nativePrincipal * FEE_BPS + BPS_DENOMINATOR - 1n) / BPS_DENOMINATOR;
      const expectedNet = nativePrincipal - expectedFee;

      // fallbackWallet must immediately succeed — late consensus must NOT extend fallback by +5 years
      await expect(
        vault.connect(fallbackWallet).claimFallback(ethers.ZeroAddress)
      ).to.changeEtherBalances([vault, fallbackWallet], [-expectedNet, expectedNet]);
      expect(await vault.status()).to.equal(3n); // Terminated
    });

    it("HIGH-2b: positive control — still extends fallback unlock by +streamingDuration when consensus is reached before baseFallbackUnlock", async function () {
      const { factory, owner, alice, bob, fallbackWallet } = await deployFixture();

      const nativePrincipal = ethers.parseEther("10");
      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address],
        [6000n, 4000n],
        2n,
        FIVE_YEARS,
        nativePrincipal
      );

      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.checkAndUpdateStatus();
      const claimStart = await vault.claimStartTime();

      // Reach consensus early on Day 10 of Claimable (strictly before baseFallbackUnlock)
      await time.increaseTo(claimStart + 10n * DAY);
      await vault.connect(alice).approveClaim();
      await vault.connect(bob).approveClaim();
      expect(await vault.consensusReachedAt()).to.be.gt(0n);
      expect(await vault.consensusReachedAt()).to.be.lt(claimStart + FALLBACK_DELAY);

      // At Day 365, fallback must STILL revert with extended unlock time
      await time.increaseTo(claimStart + FALLBACK_DELAY);
      const extendedUnlock = claimStart + FALLBACK_DELAY + FIVE_YEARS;
      await expect(
        vault.connect(fallbackWallet).claimFallback(ethers.ZeroAddress)
      )
        .to.be.revertedWithCustomError(vault, "FallbackDelayNotElapsed")
        .withArgs(extendedUnlock);

      // At claimStart + FALLBACK_DELAY + FIVE_YEARS, fallback succeeds
      await time.increaseTo(extendedUnlock);
      const expectedFee = (nativePrincipal * FEE_BPS + BPS_DENOMINATOR - 1n) / BPS_DENOMINATOR;
      const expectedNet = nativePrincipal - expectedFee;
      await expect(
        vault.connect(fallbackWallet).claimFallback(ethers.ZeroAddress)
      ).to.changeEtherBalances([vault, fallbackWallet], [-expectedNet, expectedNet]);
      expect(await vault.status()).to.equal(3n); // Terminated
    });
  });

  describe("11. Security Regression: HIGH-3 (MAX_BENEFICIARIES & Paginated Factory Views)", function () {
    it("HIGH-3a: reverts with TooManyBeneficiaries for 21 beneficiaries and succeeds for 20 beneficiaries", async function () {
      const { factory, owner, fallbackWallet } = await deployFixture();
      const VaultFactory = await ethers.getContractFactory("InheritanceVault");

      // 21 distinct non-zero beneficiaries with valid BPS summing to 10,000
      const beneficiaries21 = Array.from({ length: 21 }, (_, i) =>
        ethers.getAddress(ethers.toBeHex(BigInt(i + 1000), 20))
      );
      const bps21 = [...Array.from({ length: 20 }, () => 476n), 480n]; // 20*476 + 480 = 10000

      await expect(
        factory
          .connect(owner)
          .createVault(
            fallbackWallet.address,
            HEARTBEAT,
            GRACE_PERIOD,
            0n,
            1n,
            beneficiaries21,
            bps21
          )
      ).to.be.revertedWithCustomError(VaultFactory, "TooManyBeneficiaries");

      // 20 distinct beneficiaries summing to 10,000 must succeed
      const beneficiaries20 = beneficiaries21.slice(0, 20);
      const bps20 = Array.from({ length: 20 }, () => 500n); // 20*500 = 10000

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        beneficiaries20,
        bps20,
        1n,
        0n,
        0n
      );
      expect(await vault.MAX_BENEFICIARIES()).to.equal(20n);
      expect((await vault.getBeneficiaries()).length).to.equal(20);
    });

    it("HIGH-3b: paginates getAllVaultsPaginated, getVaultsByOwnerPaginated, and getVaultsByBeneficiaryPaginated", async function () {
      const { factory, owner, alice, bob, fallbackWallet } = await deployFixture();

      const v1 = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address],
        [10000n],
        1n,
        0n,
        0n
      );
      const v2 = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address],
        [5000n, 5000n],
        1n,
        0n,
        0n
      );
      const v3 = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address],
        [10000n],
        1n,
        0n,
        0n
      );

      const expectedAll = [
        await v1.getAddress(),
        await v2.getAddress(),
        await v3.getAddress(),
      ];

      // getAllVaultsPaginated
      const [allNormal, allTotal1] = await factory.getAllVaultsPaginated(0n, 2n);
      expect(allNormal).to.deep.equal(expectedAll.slice(0, 2));
      expect(allTotal1).to.equal(3n);

      const [allTail, allTotal2] = await factory.getAllVaultsPaginated(2n, 5n);
      expect(allTail).to.deep.equal(expectedAll.slice(2, 3));
      expect(allTotal2).to.equal(3n);

      const [allOob, allTotal3] = await factory.getAllVaultsPaginated(10n, 5n);
      expect(allOob).to.deep.equal([]);
      expect(allTotal3).to.equal(3n);

      const [allZero, allTotal4] = await factory.getAllVaultsPaginated(0n, 0n);
      expect(allZero).to.deep.equal([]);
      expect(allTotal4).to.equal(3n);

      // getVaultsByOwnerPaginated
      const [ownerNormal, ownerTotal1] = await factory.getVaultsByOwnerPaginated(
        owner.address,
        0n,
        2n
      );
      expect(ownerNormal).to.deep.equal(expectedAll.slice(0, 2));
      expect(ownerTotal1).to.equal(3n);

      const [ownerTail, ownerTotal2] = await factory.getVaultsByOwnerPaginated(
        owner.address,
        2n,
        5n
      );
      expect(ownerTail).to.deep.equal(expectedAll.slice(2, 3));
      expect(ownerTotal2).to.equal(3n);

      const [ownerOob, ownerTotal3] = await factory.getVaultsByOwnerPaginated(
        owner.address,
        10n,
        5n
      );
      expect(ownerOob).to.deep.equal([]);
      expect(ownerTotal3).to.equal(3n);

      const [ownerZero, ownerTotal4] = await factory.getVaultsByOwnerPaginated(
        owner.address,
        0n,
        0n
      );
      expect(ownerZero).to.deep.equal([]);
      expect(ownerTotal4).to.equal(3n);

      // getVaultsByBeneficiaryPaginated
      const [benNormal, benTotal1] = await factory.getVaultsByBeneficiaryPaginated(
        alice.address,
        0n,
        2n
      );
      expect(benNormal).to.deep.equal(expectedAll.slice(0, 2));
      expect(benTotal1).to.equal(3n);

      const [benTail, benTotal2] = await factory.getVaultsByBeneficiaryPaginated(
        alice.address,
        2n,
        5n
      );
      expect(benTail).to.deep.equal(expectedAll.slice(2, 3));
      expect(benTotal2).to.equal(3n);

      const [benOob, benTotal3] = await factory.getVaultsByBeneficiaryPaginated(
        alice.address,
        10n,
        5n
      );
      expect(benOob).to.deep.equal([]);
      expect(benTotal3).to.equal(3n);

      const [benZero, benTotal4] = await factory.getVaultsByBeneficiaryPaginated(
        alice.address,
        0n,
        0n
      );
      expect(benZero).to.deep.equal([]);
      expect(benTotal4).to.equal(3n);
    });
  });

  describe("12. Security Regression: MEDIUM-1 (MAX_DURATION & Fallback != Owner)", function () {
    const MAX_DURATION = 100n * 365n * DAY;

    it("MEDIUM-1a: reverts with InvalidDuration when heartbeat, grace period, or streaming duration exceeds MAX_DURATION", async function () {
      const { factory, owner, alice, fallbackWallet } = await deployFixture();
      const VaultFactory = await ethers.getContractFactory("InheritanceVault");

      // heartbeatInterval = MAX_DURATION + 1
      await expect(
        factory
          .connect(owner)
          .createVault(
            fallbackWallet.address,
            MAX_DURATION + 1n,
            GRACE_PERIOD,
            0n,
            1n,
            [alice.address],
            [10000n]
          )
      ).to.be.revertedWithCustomError(VaultFactory, "InvalidDuration");

      // gracePeriodDuration = MAX_DURATION + 1
      await expect(
        factory
          .connect(owner)
          .createVault(
            fallbackWallet.address,
            HEARTBEAT,
            MAX_DURATION + 1n,
            0n,
            1n,
            [alice.address],
            [10000n]
          )
      ).to.be.revertedWithCustomError(VaultFactory, "InvalidDuration");

      // streamingDuration = MAX_DURATION + 1
      await expect(
        factory
          .connect(owner)
          .createVault(
            fallbackWallet.address,
            HEARTBEAT,
            GRACE_PERIOD,
            MAX_DURATION + 1n,
            1n,
            [alice.address],
            [10000n]
          )
      ).to.be.revertedWithCustomError(VaultFactory, "InvalidDuration");
    });

    it("MEDIUM-1b: reverts with InvalidAddress when fallbackWallet equals owner", async function () {
      const { factory, owner, alice } = await deployFixture();
      const VaultFactory = await ethers.getContractFactory("InheritanceVault");

      await expect(
        factory
          .connect(owner)
          .createVault(
            owner.address,
            HEARTBEAT,
            GRACE_PERIOD,
            0n,
            1n,
            [alice.address],
            [10000n]
          )
      ).to.be.revertedWithCustomError(VaultFactory, "InvalidAddress");
    });
  });

  describe("13. Security Regression: MEDIUM-2 (Ceiling Fee Rounding & Dust-Aware Termination)", function () {
    it("MEDIUM-2a: applies ceiling fee rounding on micro-claim (100 wei at 50 bps -> fee 1 wei, net 99 wei)", async function () {
      const { factory, owner, alice, fallbackWallet } = await deployFixture();

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address],
        [10000n],
        1n,
        0n,
        100n
      );

      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.connect(alice).approveClaim();

      const [previewGross, previewFee, previewNet] = await vault.getClaimableAmount(
        alice.address,
        ethers.ZeroAddress
      );
      expect(previewGross).to.equal(100n);
      expect(previewFee).to.equal(1n);
      expect(previewNet).to.equal(99n);

      await expect(vault.connect(alice).claim(ethers.ZeroAddress))
        .to.emit(vault, "FundsClaimed")
        .withArgs(alice.address, ethers.ZeroAddress, 100n, 1n, 99n);

      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(1n);
      expect(await vault.status()).to.equal(3n); // Terminated
    });

    it("MEDIUM-2b: transitions to Terminated when only 1 wei unclaimable rounding dust remains (3333/3333/3334 on 100 wei)", async function () {
      const { factory, owner, alice, bob, carol, fallbackWallet } = await deployFixture();

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address, carol.address],
        [3333n, 3333n, 3334n],
        1n,
        0n,
        100n
      );

      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.connect(alice).approveClaim();

      // Each of the 3 beneficiaries claims floor(100 * 3333|3334 / 10000) = 33 wei (total 99 wei; 1 wei dust left)
      await vault.connect(alice).claim(ethers.ZeroAddress);
      expect(await vault.status()).to.equal(2n); // Still Claimable

      await vault.connect(bob).claim(ethers.ZeroAddress);
      expect(await vault.status()).to.equal(2n); // Still Claimable

      await vault.connect(carol).claim(ethers.ZeroAddress);
      expect(await vault.totalClaimedPerToken(ethers.ZeroAddress)).to.equal(99n);
      expect(await vault.accruedProtocolFees(ethers.ZeroAddress)).to.equal(3n); // 1 wei fee per claim
      expect(await vault.status()).to.equal(3n); // Terminated despite 1 wei unclaimable dust
    });

    it("MEDIUM-2c: negative control — remains Claimable with 1 wei native dust while ERC-20 is unclaimed, then terminates once ERC-20 is claimed", async function () {
      const { factory, token, owner, alice, bob, carol, fallbackWallet } =
        await deployFixture();

      const tokenPrincipal = ethers.parseUnits("1000", 18);
      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address, bob.address, carol.address],
        [3333n, 3333n, 3334n],
        1n,
        0n,
        100n
      );

      const vaultAddr = await vault.getAddress();
      const tokenAddr = await token.getAddress();
      await token.mint(owner.address, tokenPrincipal);
      await token.connect(owner).approve(vaultAddr, tokenPrincipal);
      await vault.connect(owner).depositERC20(tokenAddr, tokenPrincipal);

      await time.increase(HEARTBEAT + GRACE_PERIOD);
      await vault.connect(alice).approveClaim();

      // All 3 claim native (leaving 1 wei native dust)
      await vault.connect(alice).claim(ethers.ZeroAddress);
      await vault.connect(bob).claim(ethers.ZeroAddress);
      await vault.connect(carol).claim(ethers.ZeroAddress);

      // MUST remain Claimable because ERC-20 balance is still claimable
      expect(await vault.status()).to.equal(2n); // Claimable

      // Claim ERC-20 for all 3 beneficiaries
      await vault.connect(alice).claim(tokenAddr);
      expect(await vault.status()).to.equal(2n); // Still Claimable
      await vault.connect(bob).claim(tokenAddr);
      expect(await vault.status()).to.equal(2n); // Still Claimable
      await vault.connect(carol).claim(tokenAddr);

      // Now all claimable balances are exhausted -> Terminated
      expect(await vault.status()).to.equal(3n); // Terminated
    });
  });

  describe("14. Security Regression: MEDIUM-3 (2-Step protocolAdmin Transfer & receive() Owner Heartbeat)", function () {
    it("MEDIUM-3a: enforces 2-step protocolAdmin transfer with access controls and clean authority handoff", async function () {
      const { factory, deployer, alice, stranger } = await deployFixture();
      const newAdmin = alice;

      // Non-admin rejected
      await expect(
        factory.connect(stranger).transferProtocolAdmin(newAdmin.address)
      ).to.be.revertedWithCustomError(factory, "OnlyProtocolAdmin");

      // Zero address rejected
      await expect(
        factory.connect(deployer).transferProtocolAdmin(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(factory, "InvalidAddress");

      // Initiate 2-step transfer
      await expect(factory.connect(deployer).transferProtocolAdmin(newAdmin.address))
        .to.emit(factory, "ProtocolAdminTransferStarted")
        .withArgs(deployer.address, newAdmin.address);

      expect(await factory.pendingProtocolAdmin()).to.equal(newAdmin.address);
      expect(await factory.protocolAdmin()).to.equal(deployer.address);

      // Old admin retains authority until acceptance
      await factory.connect(deployer).setProtocolFeeBps(25n);
      expect(await factory.protocolFeeBps()).to.equal(25n);

      // Stranger cannot accept
      await expect(
        factory.connect(stranger).acceptProtocolAdmin()
      ).to.be.revertedWithCustomError(factory, "OnlyPendingProtocolAdmin");

      // Pending admin accepts
      await expect(factory.connect(newAdmin).acceptProtocolAdmin())
        .to.emit(factory, "ProtocolAdminTransferred")
        .withArgs(deployer.address, newAdmin.address);

      expect(await factory.protocolAdmin()).to.equal(newAdmin.address);
      expect(await factory.pendingProtocolAdmin()).to.equal(ethers.ZeroAddress);

      // Old admin loses authority; new admin succeeds
      await expect(
        factory.connect(deployer).setProtocolFeeBps(10n)
      ).to.be.revertedWithCustomError(factory, "OnlyProtocolAdmin");

      await factory.connect(newAdmin).setProtocolFeeBps(10n);
      expect(await factory.protocolFeeBps()).to.equal(10n);
    });

    it("MEDIUM-3b: refreshes heartbeat, restores Active, and emits Pinged when owner sends native coin directly via receive() during GracePeriod", async function () {
      const { factory, owner, alice, fallbackWallet } = await deployFixture();

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address],
        [10000n],
        1n,
        0n,
        ethers.parseEther("1")
      );
      const vaultAddr = await vault.getAddress();

      // Advance into GracePeriod and sync storage status
      await time.increase(185n * DAY);
      await vault.checkAndUpdateStatus();
      expect(await vault.status()).to.equal(1n); // GracePeriod

      const sendTx = await owner.sendTransaction({
        to: vaultAddr,
        value: ethers.parseEther("0.25"),
      });
      const receipt = await sendTx.wait();
      const block = await ethers.provider.getBlock(receipt!.blockNumber);
      const txTs = BigInt(block!.timestamp);

      await expect(sendTx).to.emit(vault, "Pinged").withArgs(owner.address, txTs);
      expect(await vault.status()).to.equal(0n); // Active restored
      expect(await vault.lastActiveTimestamp()).to.equal(txTs);
    });

    it("MEDIUM-3c: does NOT refresh heartbeat when stranger sends native coin directly via receive() during GracePeriod", async function () {
      const { factory, owner, alice, fallbackWallet, stranger } = await deployFixture();

      const vault = await createVaultFromFactory(
        factory,
        owner,
        fallbackWallet.address,
        [alice.address],
        [10000n],
        1n,
        0n,
        ethers.parseEther("1")
      );
      const vaultAddr = await vault.getAddress();
      const initialLastActive = await vault.lastActiveTimestamp();

      // Advance into GracePeriod and sync storage status
      await time.increase(185n * DAY);
      await vault.checkAndUpdateStatus();
      expect(await vault.status()).to.equal(1n); // GracePeriod

      const sendTx = await stranger.sendTransaction({
        to: vaultAddr,
        value: ethers.parseEther("0.25"),
      });
      await sendTx.wait();

      await expect(sendTx).to.not.emit(vault, "Pinged");
      expect(await vault.lastActiveTimestamp()).to.equal(initialLastActive);
      expect(await vault.status()).to.equal(1n); // Remains GracePeriod
      expect(await vault.getEffectiveStatus()).to.equal(1n); // Remains GracePeriod
    });
  });
});
