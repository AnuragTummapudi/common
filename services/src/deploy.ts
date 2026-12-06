import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { type Abi, type Hex } from "viem";
import { config, loadOwner, validateServiceEnv } from "./lib/config.js";
import { poolAbi } from "./lib/abi.js";
import { resolveRepoRoot, upsertEnvVars } from "./lib/env-file.js";
import { publicClient, walletFor, hashscanContract, hashscanTx, hederaTestnet } from "./lib/hedera.js";
import { formatTinybarsToHbar, parseHbarToTinybars, tinybarsToWeibars, weibarsToTinybars } from "./lib/units.js";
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

export function resolveDeploymentFile(customPath?: string): string {
  return customPath || resolve(resolveRepoRoot(), "services/data/deployments.json");
}

export function loadExistingDeployment(filePath = resolveDeploymentFile()): DeploymentMetadata | null {
  if (!existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as { commonPool?: DeploymentMetadata };
    return parsed.commonPool ?? null;
  } catch {
    return null;
  }
}

export function writeDeploymentAtomic(meta: DeploymentMetadata, outPath?: string): string {
  const target = resolveDeploymentFile(outPath);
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
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(updated, null, 2), "utf8");
  renameSync(tmp, target);
  return target;
}

export async function verifyDeployedPoolParameters(address: `0x${string}`) {
  const [owner, joinStake, minPot, minAdvanceAmount, minAdvanceScore, maxExposureBps, lendableLiquidity, schedulerReserve, deficit] =
    await withRetry(() =>
      Promise.all([
        publicClient.readContract({ address, abi: poolAbi, functionName: "owner" }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "joinStake" }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "minPot" }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "minAdvanceAmount" }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "minAdvanceScore" }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "maxExposureBps" }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "lendableLiquidity" }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "schedulerReserve" }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "accountingDeficit" }),
      ]),
    );

  return {
    owner,
    joinStake,
    minPot,
    minAdvanceAmount,
    minAdvanceScore,
    maxExposureBps,
    lendableLiquidity,
    schedulerReserve,
    accountingDeficit: deficit,
    accountingConsistent: deficit === 0n,
  };
}

async function main() {
  if (config.network !== "testnet") {
    throw new Error(`Deployment is testnet-only; refusing network=${config.network}`);
  }
  validateServiceEnv("deploy");
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const forceRedeploy = args.includes("--redeploy") || process.env.DEPLOY_REDEPLOY === "1";

  const owner = loadOwner();
  const { client, account } = walletFor(owner.privateKey);

  const chainId = await withRetry(() => publicClient.getChainId());
  if (chainId !== hederaTestnet.id) {
    throw new Error(`Refusing deploy: expected Hedera testnet chainId ${hederaTestnet.id}, got ${chainId}`);
  }

  // Reuse existing verified deployment unless deliberate redeploy requested
  const existingMeta = loadExistingDeployment();
  const candidateAddr =
    /^0x[0-9a-fA-F]{40}$/.test(config.poolAddress) && config.poolAddress !== "0x0000000000000000000000000000000000000000"
      ? config.poolAddress
      : existingMeta?.address;

  if (candidateAddr && /^0x[0-9a-fA-F]{40}$/.test(candidateAddr) && !forceRedeploy) {
    const code = await withRetry(() => publicClient.getCode({ address: candidateAddr }));
    if (code && code !== "0x") {
      const checks = await verifyDeployedPoolParameters(candidateAddr);
      upsertEnvVars({ POOL_ADDRESS: candidateAddr, VITE_POOL_ADDRESS: candidateAddr });
      console.log(`Reusing verified CommonPool at ${candidateAddr} (pass --redeploy to deploy a new contract)`);
      console.log("HashScan:", hashscanContract(candidateAddr));
      console.log("On-chain check:", {
        owner: checks.owner,
        joinStakeTinybars: checks.joinStake.toString(),
        minPotTinybars: checks.minPot.toString(),
        minAdvanceTinybars: checks.minAdvanceAmount.toString(),
        minAdvanceScore: checks.minAdvanceScore.toString(),
        maxExposureBps: checks.maxExposureBps.toString(),
        lendableLiquidityTinybars: checks.lendableLiquidity.toString(),
        schedulerReserveTinybars: checks.schedulerReserve.toString(),
        accountingDeficit: checks.accountingDeficit.toString(),
      });
      return;
    }
  }

  const artifactPath = resolve(resolveRepoRoot(), "contracts/out/CommonPool.sol/CommonPool.json");
  const artifact = JSON.parse(readFileSync(artifactPath, "utf8")) as {
    abi: Abi;
    bytecode: { object: Hex };
    deployedBytecode?: { object: Hex };
  };

  const initBytes = (artifact.bytecode.object.length - 2) / 2;
  const runtimeBytes = artifact.deployedBytecode ? (artifact.deployedBytecode.object.length - 2) / 2 : initBytes;
  if (initBytes === 0 || runtimeBytes > MAX_BYTECODE_BYTES) {
    throw new Error(`Invalid contract bytecode size: init=${initBytes}B runtime=${runtimeBytes}B (limit ${MAX_BYTECODE_BYTES}B)`);
  }

  const schedulerFundingTinybars = parseHbarToTinybars(process.env.SCHEDULER_FUNDING_HBAR || "5");
  const valueWeibars = tinybarsToWeibars(schedulerFundingTinybars);

  const balanceWeibars = await withRetry(() => publicClient.getBalance({ address: account.address }));
  const balanceTinybars = weibarsToTinybars(balanceWeibars, "floor");
  const minRequiredWeibars = valueWeibars + tinybarsToWeibars(parseHbarToTinybars("2")); // 2 HBAR gas buffer
  if (balanceWeibars < minRequiredWeibars) {
    throw new Error(
      `Insufficient owner balance (${formatTinybarsToHbar(balanceTinybars)} HBAR); need at least ${formatTinybarsToHbar(weibarsToTinybars(minRequiredWeibars, "floor"))} HBAR`,
    );
  }

  console.log("=== CommonPool Deploy Preflight ===");
  console.log(`chainId=${chainId} deployer=${account.address} balance=${formatTinybarsToHbar(balanceTinybars)} HBAR`);
  console.log(`bytecode: init=${initBytes}B runtime=${runtimeBytes}B | schedulerArg=${SCHEDULER}`);
  console.log(`schedulerFunding=${formatTinybarsToHbar(schedulerFundingTinybars)} HBAR (${schedulerFundingTinybars} tinybars)`);

  if (dryRun) {
    console.log("Dry run complete — no deployment transaction sent.");
    return;
  }

  const hash = await client.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode.object,
    args: [SCHEDULER],
    value: valueWeibars,
    account,
  });
  console.log("deploy tx:", hashscanTx(hash));

  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
  if (receipt.status !== "success" || !receipt.contractAddress) {
    throw new Error(`Deployment failed with status=${receipt.status}`);
  }

  const runtimeCode = await withRetry(() => publicClient.getCode({ address: receipt.contractAddress! }));
  if (!runtimeCode || runtimeCode === "0x") {
    throw new Error(`No runtime bytecode found at ${receipt.contractAddress}`);
  }

  const verified = await verifyDeployedPoolParameters(receipt.contractAddress);
  if (!verified.accountingConsistent) {
    throw new Error(`Post-deploy accounting check failed: deficit=${verified.accountingDeficit}`);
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
  const envFile = upsertEnvVars({
    POOL_ADDRESS: receipt.contractAddress,
    VITE_POOL_ADDRESS: receipt.contractAddress,
  });

  console.log("CommonPool deployed & verified at:", receipt.contractAddress);
  console.log("HashScan:", hashscanContract(receipt.contractAddress));
  console.log("Metadata saved:", outFile);
  console.log("Updated .env POOL_ADDRESS & VITE_POOL_ADDRESS:", envFile);
  console.log("Verified parameters:", {
    owner: verified.owner,
    joinStakeTinybars: verified.joinStake.toString(),
    minPotTinybars: verified.minPot.toString(),
    minAdvanceTinybars: verified.minAdvanceAmount.toString(),
    schedulerReserveTinybars: verified.schedulerReserve.toString(),
    accountingDeficit: verified.accountingDeficit.toString(),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
