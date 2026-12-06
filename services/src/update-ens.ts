import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createPublicClient, createWalletClient, encodeFunctionData, http, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { config, loadAgents, loadScoreAgent, loadScoreSigners } from "./lib/config.js";
import { buildSupplementaryIntelligence, computeScore } from "./lib/score.js";
import { strategyForAgent } from "./lib/treasury.js";
import {
  ENSV2_SEPOLIA,
  assertPublicEndpointUrl,
  buildEnsV2AgentRecords,
  encodeDnsNameHex,
  inspectEnsV2Parent,
  permissionedResolverV2Abi,
  resolveEnsV2Text,
} from "./lib/ensv2.js";

export interface PlannedEnsWrite {
  fqdn: string;
  dnsName: Hex;
  resolver: Address;
  key: string;
  value: string;
  calldata: Hex;
  category: "service" | "credit";
}

function getSepoliaPrivateKey(): `0x${string}` | null {
  const raw = process.env.ENS_PRIVATE_KEY || process.env.SEPOLIA_PRIVATE_KEY || "";
  if (!raw || raw.includes("xxxxx") || raw === "0x...") return null;
  const hex = raw.startsWith("0x") ? raw : `0x${raw}`;
  return /^0x[0-9a-fA-F]{64}$/.test(hex) ? (hex as `0x${string}`) : null;
}

async function main() {
  const args = process.argv.slice(2);
  const execute = args.includes("--execute");
  const parentName = config.ensParent === "common.eth" ? "commoncredit.eth" : config.ensParent;
  const publicBureauBase = assertPublicEndpointUrl(
    process.env.SCORE_URL || process.env.VITE_SCORE_API_URL || "",
  );

  const pub = createPublicClient({ chain: sepolia, transport: http(config.sepoliaRpcUrl) });
  const parent = await inspectEnsV2Parent(pub, parentName);
  const resolver = (
    process.env.ENS_RESOLVER_ADDRESS && /^0x[0-9a-fA-F]{40}$/.test(process.env.ENS_RESOLVER_ADDRESS)
      ? process.env.ENS_RESOLVER_ADDRESS
      : parent.resolver
  ) as Address;

  if (!/^0x[0-9a-fA-F]{40}$/.test(resolver) || resolver === "0x0000000000000000000000000000000000000000") {
    throw new Error(`No ENSv2 PermissionedResolver found for ${parentName}`);
  }

  const scoreAgent = loadScoreAgent();
  const signers = loadScoreSigners();
  const bureauIssuer = privateKeyToAccount(signers[0]).address;
  const scoreAddr = privateKeyToAccount(scoreAgent.privateKey).address;
  const onlyArg = args.find((a) => a.startsWith("--only="));
  const onlySet = onlyArg ? new Set(onlyArg.replace("--only=", "").split(",").map((s) => s.trim())) : null;

  const allTargets = [
    {
      sublabel: "score",
      displayName: "Common Credit Bureau",
      description: "x402 counterparty credit bureau emitting EIP-712 CommonScore/1 attestations on Hedera testnet",
      strategy: "bureau_attester",
      accountId: scoreAgent.accountId,
      evmAddress: scoreAddr,
      serviceUrl: `${publicBureauBase}/score`,
    },
    ...loadAgents().map((a) => ({
      sublabel: a.name,
      displayName: `Common ${a.name[0].toUpperCase()}${a.name.slice(1)} Agent`,
      description: `Common credit union member agent (${a.description}) on Hedera testnet`,
      strategy: strategyForAgent(a.name),
      accountId: a.accountId,
      evmAddress: privateKeyToAccount(a.privateKey).address,
      serviceUrl: `${publicBureauBase}`, // routes via public gateway metadata until dedicated per-agent tunnel
    })),
  ];

  const targets = onlySet ? allTargets.filter((t) => onlySet.has(t.sublabel)) : allTargets;
  if (targets.length === 0) {
    throw new Error(`No matching ENS targets for ${onlyArg}`);
  }

  const planned: PlannedEnsWrite[] = [];
  for (const t of targets) {
    const fqdn = `${t.sublabel}.${parentName}`;
    const dnsName = encodeDnsNameHex(fqdn);
    const report = await computeScore(t.evmAddress);
    const intel = await buildSupplementaryIntelligence(report, { agentLabel: t.sublabel });
    const records = buildEnsV2AgentRecords({
      agentName: t.sublabel,
      displayName: t.displayName,
      description: t.description,
      strategy: t.strategy,
      hederaAccountId: t.accountId,
      hederaEvmAddress: t.evmAddress,
      serviceUrl: t.serviceUrl,
      bureauUrl: publicBureauBase,
      bureauIssuer,
      creditScore: report.score,
      updatedAt: report.updatedAt,
      riskClassification: intel.riskClassification,
      recommendedLimitTinybars: intel.offchainRecommendedLimitTinybars,
    });

    for (const [key, value] of Object.entries(records.serviceRecords)) {
      planned.push({
        fqdn,
        dnsName,
        resolver,
        key,
        value,
        calldata: encodeFunctionData({ abi: permissionedResolverV2Abi, functionName: "setText", args: [dnsName, key, value] }),
        category: "service",
      });
    }
    for (const [key, value] of Object.entries(records.creditRecords)) {
      planned.push({
        fqdn,
        dnsName,
        resolver,
        key,
        value,
        calldata: encodeFunctionData({ abi: permissionedResolverV2Abi, functionName: "setText", args: [dnsName, key, value] }),
        category: "credit",
      });
    }
  }

  console.log("=== Common 2.0 ENSv2 Subname & Metadata Plan ===");
  console.log({
    chain: "sepolia (11155111)",
    ethRegistryV2: ENSV2_SEPOLIA.ethRegistry,
    universalResolverV2: ENSV2_SEPOLIA.universalResolverV2,
    parentName,
    parentOwner: parent.owner,
    subregistry: parent.subregistry,
    resolver,
    subnames: targets.map((t) => `${t.sublabel}.${parentName}`),
    plannedTextWrites: planned.length,
  });

  const key = getSepoliaPrivateKey();
  const batches = targets.map((t) => {
    const fqdn = `${t.sublabel}.${parentName}`;
    const calls = planned.filter((p) => p.fqdn === fqdn);
    const multicallData = encodeFunctionData({
      abi: permissionedResolverV2Abi,
      functionName: "multicall",
      args: [calls.map((c) => c.calldata)],
    });
    return { fqdn, recordCount: calls.length, multicallData };
  });

  if (!execute || !key) {
    console.log("\nDry-run mode (no Sepolia transactions sent).");
    if (!key) {
      console.log(`BLOCKED: Parent owner is ${parent.owner}. Set an authorized ENS_PRIVATE_KEY in .env (never paste seed phrases) or submit the multicall batch(es) via MetaMask from ${parent.owner} to resolver ${resolver}.`);
    }
    for (const batch of batches) {
      let sim = "UNCHECKED";
      try {
        await pub.call({ account: parent.owner, to: resolver, data: batch.multicallData });
        sim = "SIMULATION_OK";
      } catch (e) {
        sim = `SIMULATION_REVERT: ${e instanceof Error ? e.message.slice(0, 100) : String(e)}`;
      }
      console.log(`\nBatch ${batch.fqdn} (${batch.recordCount} records, ${sim}):`);
      console.log(`  to: ${resolver}`);
      console.log(`  dataPrefix: ${batch.multicallData.slice(0, 66)}... (${batch.multicallData.length} hex chars)`);
    }
    return;
  }

  const signer = privateKeyToAccount(key);
  const wallet = createWalletClient({ account: signer, chain: sepolia, transport: http(config.sepoliaRpcUrl) });
  console.log(`Executing ${batches.length} ENSv2 multicall batch transaction(s) (${planned.length} records total) via signer ${signer.address}...`);

  for (const batch of batches) {
    const hash = await wallet.writeContract({
      address: resolver,
      abi: permissionedResolverV2Abi,
      functionName: "multicall",
      args: [planned.filter((p) => p.fqdn === batch.fqdn).map((p) => p.calldata)],
    });
    const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 60_000 });
    if (receipt.status !== "success") {
      throw new Error(`ENSv2 multicall reverted for ${batch.fqdn}: ${hash}`);
    }
    console.log(`[ensv2] ${batch.fqdn} (${batch.recordCount} records) -> https://sepolia.etherscan.io/tx/${hash}`);
  }

  // Read-back verify via UniversalResolverV2
  const verifyScoreUrl = await resolveEnsV2Text(pub, `score.${parentName}`, "common.bureau.url");
  console.log("UniversalResolverV2 verify score.common.bureau.url:", verifyScoreUrl);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
