# Inheritance Vault

**Self-custody crypto inheritance protocol on BNB Smart Chain (Testnet) with a dead-man's switch heartbeat, M-of-N beneficiary consensus, linear vesting streams, fallback rescue, and an owner master veto.**

- **Live App:** [crypto-inheritance-vault.vercel.app](https://crypto-inheritance-vault.vercel.app)
- **Network:** BNB Smart Chain Testnet (Chain ID `97`)
- **Verified Factory Contract:** [`0x3D16d0B1B9337A37dce0a407FE823Eae5B18dd3F`](https://testnet.bscscan.com/address/0x3D16d0B1B9337A37dce0a407FE823Eae5B18dd3F#code) (BscScan Source Code Verified — Exact Match)

---

## The Problem

Self-custody crypto holders face an unsolved estate-planning dilemma:

1. **Key loss equals permanent asset loss:** Keeping private keys strictly private protects assets today, but leaves heirs locked out permanently if the owner becomes incapacitated or passes away.
2. **Sharing seed phrases or plain multisigs breaks sovereignty:** Handing keys to family or lawyers early creates theft and premature-access risks; plain multisigs still cannot distinguish between an active owner and an unreachable one.
3. **Naive timelock contracts break in production:** Unanchored unlock timestamps slip whenever nobody pokes the contract on unlock day, late approvals can grief fallback recovery, and push-based protocol fees can DoS beneficiary withdrawals if a fee recipient reverts.

**Inheritance Vault** solves this with isolated, owner-deployed smart contracts that require zero off-chain backend servers and keep 100% custody with the owner while active.

---

## Architecture

Each owner deploys an isolated `InheritanceVault` instance via `InheritanceVaultFactory`. The frontend reads and writes directly to the blockchain via Wagmi and Viem—there is no off-chain API, database, or custodial relayer.

```mermaid
flowchart LR
    Owner["Owner Wallet"] -->|"createVault() + tBNB"| Factory["InheritanceVaultFactory"]
    Factory -->|"deploys isolated"| Vault["InheritanceVault"]
    Owner -->|"ping() / deposit() / depositERC20() / receive()"| Vault
    Owner -->|"emergencyRevoke() (master veto)"| Vault
    Heirs["Beneficiaries (1..20)"] -->|"approveClaim() (M-of-N) -> claim() / streamWithdraw()"| Vault
    Fallback["Fallback Custodian (!= owner)"] -->|"claimFallback() after 365d"| Vault
    FeeRecipient["Protocol Fee Recipient"] -->|"withdrawProtocolFees() (pull)"| Vault
```

### Vault Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Active: "Factory.createVault()"
    Active --> GracePeriod: "now >= lastActiveTimestamp + heartbeatInterval"
    GracePeriod --> Active: "Owner ping() / deposit()"
    GracePeriod --> Claimable: "now >= lastActiveTimestamp + heartbeatInterval + gracePeriodDuration"
    Active --> Terminated: "Owner emergencyRevoke()"
    GracePeriod --> Terminated: "Owner emergencyRevoke()"
    Claimable --> Terminated: "Owner emergencyRevoke() or 100% claimed / fallback swept"
```

---

## Smart Contract Design & Security Guarantees

### Core Mechanics
- **Isolated Per-Owner Vaults:** `InheritanceVaultFactory` deploys a dedicated `InheritanceVault` per configuration and indexes vaults by owner and beneficiary (with overflow-safe paginated views `getAllVaultsPaginated`, `getVaultsByOwnerPaginated`, and `getVaultsByBeneficiaryPaginated`).
- **Dual Asset Support:** Holds native coin (`tBNB` via `address(0)`) and up to `MAX_TRACKED_TOKENS = 20` ERC-20 tokens (`SafeERC20` with actual balance-delta accounting).
- **Lump-Sum or Linear Streaming:** Supports immediate lump-sum claims (`streamingDuration == 0`) or second-by-second non-dilutive linear vesting (`streamingDuration > 0`) up to `MAX_DURATION = 100 * 365 days`.
- **Owner Master Veto (`emergencyRevoke`):** At any time before `Terminated`, the owner can cancel the vault, sweep remaining unaccrued principal back, and preserve any already-accrued protocol fees for separate pull withdrawal.
- **0% Upfront / 0.5% Success Fee:** `MAX_FEE_BPS = 50` (0.5%) applies only on beneficiary or fallback payouts—never on owner deposits or `emergencyRevoke()`.

### Hardened Security Invariants
- **Deterministic Unlock Anchoring:** `claimStartTime` is anchored to `lastActiveTimestamp + heartbeatInterval + gracePeriodDuration` rather than the block timestamp of the first state-sync call, preventing delayed pokes from shifting vesting schedules or adding extra days to the 365-day fallback delay.
- **Anti-Front-Run Fallback Cutoff (`consensusReachedAt`):** Quorum timestamp is recorded once when `approvalCount == minApprovalsRequired`. On streaming vaults, `claimFallback()` extends by `+streamingDuration` only if consensus was reached strictly before `claimStartTime + FALLBACK_DELAY`, blocking late-approval griefing.
- **Ceiling Fee & Dust-Aware Termination:** Protocol fees use ceiling rounding (`_calculateFee`) to close zero-fee micro-claim evasion, while `_tryMarkTerminated` detects when all beneficiaries (`<= 20`) have zero remaining claimable shares so `1 wei` integer-division dust does not lock a vault out of `Terminated`.
- **Pull-Payment Fee Isolation & Sweep Safety:** Accrued fees are stored in `accruedProtocolFees[token]` and pulled via `withdrawProtocolFees()`, preventing a reverting fee recipient from blocking claims; `emergencyRevoke()` uses non-reverting `_tryPayoutERC20` with `TokenSweepFailed` events and `emergencyRevokeToken()` recovery.
- **2-Step Admin Rotation & Bounded Inputs:** `InheritanceVaultFactory` enforces `transferProtocolAdmin` + `acceptProtocolAdmin`, `MAX_BENEFICIARIES = 20`, `MAX_DURATION = 100 * 365 days`, and `_fallbackWallet != _owner`.

---

## Tech Stack

- **Smart Contracts:** Solidity `^0.8.20`, OpenZeppelin Contracts `v5` (`ReentrancyGuard`, `SafeERC20`), Hardhat `2.29.x`, TypeChain, Chai/Mocha (`28 passing` unit & security regression tests)
- **Frontend:** React `19`, TypeScript (strict), Vite `6`, Tailwind CSS `v4`, Wagmi `v2`, Viem `v2`, RainbowKit `2.2.11` (`qr` pinned to `0.5.5`), Framer Motion, Radix UI, bilingual `EN` / `ID` support, and `.ics` calendar heartbeat reminders

---

## Repository Structure

```text
crypto-inheritance-vault/
├── contracts/
│   ├── InheritanceVault.sol           # Core isolated vault state machine & payouts
│   ├── InheritanceVaultFactory.sol    # Vault deployer, paginated registry & 2-step admin
│   └── mocks/                         # ERC-20 & reverting-recipient test mocks
├── test/
│   └── InheritanceVault.test.ts       # 28 unit & security regression tests
├── scripts/
│   ├── deploy.ts                      # Hardhat BSC Testnet deploy script
│   └── redeploy-and-vercel-wizard.sh  # Interactive bash wizard for redeploy, verify & Vercel setup
├── frontend/
│   ├── src/components/                # CreateVaultForm, OwnerDashboard, HeirDashboard, VaultCard
│   ├── src/lib/contracts.ts           # Synchronized ABIs, protocol constants & factory address
│   └── src/lib/                       # Wagmi config, EN/ID translations, .ics generator
├── hardhat.config.ts
└── DESIGN.md                          # Editorial UI & interaction standards
```

---

## Local Setup & Verification

### 1. Contracts (`npm`)

```bash
npm install
npm run compile
npm test
npx tsc --noEmit
```

To deploy and verify on BSC Testnet, configure `.env` from `.env.example` (never commit `.env`), or run the interactive setup wizard:

```bash
bash scripts/redeploy-and-vercel-wizard.sh
```

### 2. Frontend (`bun`)

> **Important:** Use `bun` (not `npm`) in `frontend/` so `"overrides": { "qr": "0.5.5" }` and `"resolutions": { "qr": "0.5.5" }` in `frontend/package.json` remain active for RainbowKit QR rendering.

```bash
cd frontend
cp .env.example .env
bun install
bun run build
bun run dev
```

---

## License

This project is licensed under the [MIT License](LICENSE).
