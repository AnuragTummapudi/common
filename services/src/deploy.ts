import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { type Abi, type Hex } from "viem";
import { config, loadOwner, validateServiceEnv } from "./lib/config.js";
import { publicClient, walletFor, hashscanContract, hederaTestnet } from "./lib/hedera.js";
import { parseHbarToTinybars, tinybarsToWeibars, weibarsToTinybars } from "./lib/units.js";
import { withRetry } from "./lib/transactions.js";

const SCHEDULER = "0x000000000000000000000000000000000000016b" as const;
const MAX_BYTECODE_BYTES = 24_576;

export interface DeploymentMetadata {
  network: string;
  chainId: number;
  contractName: string;
  address: `0x${string}`;
  txHash: Hex;
  blockNumber: string;
  deployer: `0x${string}`;
  constructorArgs: [string];
  schedulerFundingTinybars: string;
  abiVersion: string;
  hcsTopicId?: string;
  deployedAt: string;
}

export function writeDeploymentAtomic(meta: DeploymentMetadata, outPath?: string): string {
  const target = outPath || resolve(process.cwd(), "data/deployments.json");
  mkdirSync(dirname(target), { recursive: true });
  let existing: Record<string, unknown> = {};
  if (existsSync(target)) {
    try {
      existing = JSON.parse(readFileSync(target, "utf8")) as Record<string, unknown>;
    } catch {
      existing = {};
    }
  }
  const updated = { ...existing, commonPool: meta };
  const tmp = `${target}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(updated, null, 2), "utf8");
  renameSync(tmp, target);
  return target;
}

async function main() {
  validateServiceEnv("deploy");
  const owner = loadOwner();
  const { client, account } = walletFor(owner.privateKey);

  const chainId = await withRetry(() => publicClient.getChainId());
  if (chainId !== hederaTestnet.id) {
    throw new Error(`Refusing deploy: expected Hedera testnet chainId ${hederaTestnet.id}, got ${chainId}`);
  }

  const artifactPath = new URL("../../contracts/out/CommonPool.sol/CommonPool.json", import.meta.url);
  const artifact = JSON.parse(readFileSync(artifactPath, "utf8")) as {
    abi: Abi;
    bytecode: { object: Hex };
  };

  const bytecodeSize = (artifact.bytecode.object.length - 2) / 2;
  if (bytecodeSize === 0 || bytecodeSize > MAX_BYTECODE_BYTES) {
    throw new Error(`Invalid contract bytecode size: ${bytecodeSize} bytes (limit ${MAX_BYTECODE_BYTES})`);
  }

  const schedulerFundingTinybars = parseHbarToTinybars(process.env.SCHEDULER_FUNDING_HBAR || "10");
  const valueWeibars = tinybarsToWeibars(schedulerFundingTinybars);

  const balanceWeibars = await withRetry(() => publicClient.getBalance({ address: account.address }));
  const minRequiredWeibars = valueWeibars + tinybarsToWeibars(parseHbarToTinybars("2")); // 2 HBAR gas buffer
  if (balanceWeibars < minRequiredWeibars) {
    throw new Error(
      `Insufficient owner balance (${weibarsToTinybars(balanceWeibars, "floor")} tinybars); need at least ${weibarsToTinybars(minRequiredWeibars, "floor")} tinybars`,
    );
  }

  const gasEstimate = await publicClient.estimateGas({
    account: account.address,
    data: artifact.bytecode.object,
    value: valueWeibars,
  }).catch(() => 3_000_000n);
  console.log(`preflight ok: chain=${chainId} bytecode=${bytecodeSize}B estGas=${gasEstimate}`);

  const hash = await client.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode.object,
    args: [SCHEDULER],
    value: valueWeibars,
    account,
  });
  console.log("deploy tx:", hash);

  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 45_000 });
  if (receipt.status !== "success" || !receipt.contractAddress) {
    throw new Error(`Deployment failed with status=${receipt.status}`);
  }

  const runtimeCode = await withRetry(() => publicClient.getCode({ address: receipt.contractAddress! }));
  if (!runtimeCode || runtimeCode === "0x") {
    throw new Error(`No runtime bytecode found at ${receipt.contractAddress}`);
  }

  const meta: DeploymentMetadata = {
    network: `hedera:${config.network}`,
    chainId,
    contractName: "CommonPool",
    address: receipt.contractAddress,
    txHash: hash,
    blockNumber: receipt.blockNumber.toString(),
    deployer: account.address,
    constructorArgs: [SCHEDULER],
    schedulerFundingTinybars: schedulerFundingTinybars.toString(),
    abiVersion: "2.0.0",
    hcsTopicId: config.hcsTopicId || undefined,
    deployedAt: new Date().toISOString(),
  };

  const outFile = writeDeploymentAtomic(meta);
  console.log("CommonPool deployed at:", receipt.contractAddress);
  console.log("HashScan:", hashscanContract(receipt.contractAddress));
  console.log("Deployment metadata saved to:", outFile);
  console.log("\nAdd this to .env:\nPOOL_ADDRESS=" + receipt.contractAddress);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
