import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying InheritanceVaultFactory with account:", deployer.address);

  const feeRecipient = process.env.PROTOCOL_FEE_RECIPIENT || deployer.address;
  const protocolFeeBps = 50; // 0.5% automated distribution fee

  const Factory = await ethers.getContractFactory("InheritanceVaultFactory");
  const factory = await Factory.deploy(feeRecipient, protocolFeeBps);
  await factory.waitForDeployment();

  const address = await factory.getAddress();
  console.log("InheritanceVaultFactory deployed to:", address);
  console.log("Protocol Fee Recipient:", feeRecipient);
  console.log("Protocol Fee (bps):", protocolFeeBps);
  console.log("\nVerify on BscScan Testnet with:");
  console.log(
    `npx hardhat verify --network bscTestnet ${address} "${feeRecipient}" ${protocolFeeBps}`
  );
}

main().catch((error) => {
  console.error("Deployment failed:", error);
  process.exitCode = 1;
});
