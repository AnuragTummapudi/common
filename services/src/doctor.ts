import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { config, loadGeminiProviderConfig, loadGroqProviderConfig } from "./lib/config.js";
import { checkGitignoreCoverage, isConfiguredEnvValue, readEnvMap, resolveEnvPath, resolveRepoRoot } from "./lib/env-file.js";
import { publicClient, hederaTestnet } from "./lib/hedera.js";
import { resolveStateFile } from "./lib/store.js";
import { formatTinybarsToHbar, weibarsToTinybars } from "./lib/units.js";
import { PROVISION_ROLES, verifySdkAndViemEcdsaKey } from "./provision.js";
import { runAiProviderChainCheck } from "./ai-check.js";

export type DoctorStatus = "PASS" | "WARN" | "BLOCKED" | "FAIL";

export interface DoctorCheckItem {
  id: string;
  label: string;
  status: DoctorStatus;
  detail: string;
  nextAction?: string;
}

export interface DoctorReport {
  overallReady: boolean;
  items: DoctorCheckItem[];
  nextAction: string;
}

function getEnvOrFile(name: string, fileMap: Record<string, string>): string | undefined {
  return process.env[name] || fileMap[name];
}

export async function runDoctor(opts: { liveAiCheck?: boolean } = {}): Promise<DoctorReport> {
  const rootDir = resolveRepoRoot();
  const envPath = resolveEnvPath(rootDir);
  const fileMap = readEnvMap(envPath);
  const items: DoctorCheckItem[] = [];

  // 1. Node.js & workspace dependencies
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  const hasNodeModules = existsSync(resolve(rootDir, "node_modules/@x402/hedera"));
  items.push({
    id: "node_deps",
    label: "Node.js & dependencies",
    status: nodeMajor >= 20 && hasNodeModules ? "PASS" : "FAIL",
    detail: `Node v${process.versions.node}, @x402/hedera installed=${hasNodeModules}`,
    nextAction: hasNodeModules ? undefined : "Run `npm install` at repository root",
  });

  // 2. Foundry availability
  try {
    const forgeVer = execFileSync("forge", ["--version"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim().split("\n")[0];
    items.push({ id: "foundry", label: "Foundry toolchain", status: "PASS", detail: forgeVer });
  } catch {
    items.push({ id: "foundry", label: "Foundry toolchain", status: "WARN", detail: "forge not found on PATH" });
  }

  // 3. Local .env & .gitignore
  const envExists = existsSync(envPath);
  const gitignore = checkGitignoreCoverage(rootDir);
  let permOk = false;
  if (envExists) {
    try {
      permOk = (statSync(envPath).mode & 0o077) === 0;
    } catch {
      permOk = false;
    }
  }
  items.push({
    id: "local_config",
    label: "Local .env & .gitignore",
    status: envExists && gitignore.ok ? (permOk ? "PASS" : "WARN") : "BLOCKED",
    detail: `envExists=${envExists}, gitignoreOk=${gitignore.ok}, chmod600=${permOk}`,
    nextAction: !envExists ? "Run `npm --workspace services run setup -- --write`" : !gitignore.ok ? `Add ${gitignore.missingRules.join(", ")} to .gitignore` : undefined,
  });

  // 4 & 9. JSON-RPC connectivity & Hedera testnet chainId === 296
  let rpcOk = false;
  try {
    const chainId = await publicClient.getChainId();
    rpcOk = chainId === hederaTestnet.id;
    items.push({
      id: "rpc",
      label: "Hedera JSON-RPC & chainId",
      status: rpcOk ? "PASS" : "FAIL",
      detail: `RPC ${config.rpcUrl} returned chainId=${chainId} (expected ${hederaTestnet.id})`,
      nextAction: rpcOk ? undefined : "Verify HEDERA_NETWORK=testnet and HEDERA_RPC_URL",
    });
  } catch (err) {
    items.push({
      id: "rpc",
      label: "Hedera JSON-RPC & chainId",
      status: "FAIL",
      detail: err instanceof Error ? err.message : String(err),
      nextAction: "Verify network access to HEDERA_RPC_URL",
    });
  }

  // 5 & 6 & 7. Owner credentials, native+EVM association, balance
  const ownerId = getEnvOrFile("OWNER_ACCOUNT_ID", fileMap);
  const ownerKeyRaw = getEnvOrFile("OWNER_PRIVATE_KEY", fileMap);
  let ownerEvm: `0x${string}` | undefined;
  let ownerBalanceTinybars = 0n;
  if (isConfiguredEnvValue(ownerId) && /^\d+\.\d+\.\d+$/.test(ownerId.trim()) && isConfiguredEnvValue(ownerKeyRaw) && /^(0x)?[0-9a-fA-F]{64}$/.test(ownerKeyRaw.trim())) {
    const normalized = (ownerKeyRaw.trim().startsWith("0x") ? ownerKeyRaw.trim() : `0x${ownerKeyRaw.trim()}`) as `0x${string}`;
    const check = verifySdkAndViemEcdsaKey(normalized);
    ownerEvm = check.evmAddress;
    items.push({
      id: "owner_creds",
      label: "Owner credentials & SDK/EVM association",
      status: check.matches ? "PASS" : "FAIL",
      detail: `accountId=${ownerId.trim()} evm=${check.evmAddress} parity=${check.matches}`,
    });

    if (rpcOk) {
      try {
        // Verify via both JSON-RPC balance and Mirror Node association
        const [balWeibars, mirrorAcc] = await Promise.all([
          publicClient.getBalance({ address: ownerEvm }),
          fetch(`${config.mirrorUrl}/api/v1/accounts/${ownerId.trim()}`, { signal: AbortSignal.timeout(4000) }),
        ]);
        ownerBalanceTinybars = weibarsToTinybars(balWeibars, "floor");
        let aliasMatch = true;
        let mirrorDetail = `mirror HTTP ${mirrorAcc.status}`;
        if (mirrorAcc.ok) {
          const accJson = (await mirrorAcc.json()) as { evm_address?: string; account?: string };
          aliasMatch = !accJson.evm_address || accJson.evm_address.toLowerCase() === ownerEvm.toLowerCase();
          mirrorDetail = `mirror evm=${accJson.evm_address ?? "n/a"} aliasMatch=${aliasMatch}`;
        }
        const minRecommended = parseHbar("15");
        items.push({
          id: "owner_balance",
          label: "Owner testnet HBAR balance",
          status: !aliasMatch ? "FAIL" : ownerBalanceTinybars >= minRecommended ? "PASS" : "WARN",
          detail: `${formatTinybarsToHbar(ownerBalanceTinybars)} HBAR (${mirrorDetail})`,
          nextAction: ownerBalanceTinybars < minRecommended ? "Fund OWNER account from https://portal.hedera.com/ (>= 15 HBAR recommended for provisioning + deploy)" : undefined,
        });
      } catch (err) {
        items.push({ id: "owner_balance", label: "Owner testnet HBAR balance", status: "WARN", detail: err instanceof Error ? err.message : String(err) });
      }
    } else {
      items.push({ id: "owner_balance", label: "Owner testnet HBAR balance", status: "BLOCKED", detail: "Skipped due to RPC failure" });
    }
  } else {
    items.push({
      id: "owner_creds",
      label: "Owner credentials & SDK/EVM association",
      status: "BLOCKED",
      detail: "OWNER_ACCOUNT_ID or OWNER_PRIVATE_KEY missing/placeholder",
      nextAction: "Set OWNER_ACCOUNT_ID and OWNER_PRIVATE_KEY in local .env from https://portal.hedera.com/",
    });
    items.push({
      id: "owner_balance",
      label: "Owner testnet HBAR balance",
      status: "BLOCKED",
      detail: "Owner credentials required first",
    });
  }

  // 8. Agent accounts provisioning
  const missingRoles = PROVISION_ROLES.filter((r) => {
    const u = r.toUpperCase();
    return !isConfiguredEnvValue(getEnvOrFile(`${u}_ACCOUNT_ID`, fileMap)) || !isConfiguredEnvValue(getEnvOrFile(`${u}_PRIVATE_KEY`, fileMap));
  });
  items.push({
    id: "agent_accounts",
    label: "Provisioned agent accounts (ATLAS, ECHO, NOVA, SCORE, BUYER)",
    status: missingRoles.length === 0 ? "PASS" : "BLOCKED",
    detail: missingRoles.length === 0 ? "All 5 accounts configured" : `Missing: ${missingRoles.join(", ")}`,
    nextAction: missingRoles.length === 0 ? undefined : "Run `npm --workspace services run provision -- --execute`",
  });

  // 10. Mirror Node connectivity
  try {
    const res = await fetch(`${config.mirrorUrl}/api/v1/network/nodes?limit=1`, { signal: AbortSignal.timeout(4000) });
    const json = res.ok ? ((await res.json()) as { nodes?: unknown[] }) : {};
    const valid = res.ok && Array.isArray(json.nodes) && json.nodes.length > 0;
    items.push({
      id: "mirror_node",
      label: "Mirror Node REST API",
      status: valid ? "PASS" : "FAIL",
      detail: `${config.mirrorUrl} HTTP ${res.status} nodes=${json.nodes?.length ?? 0}`,
    });
  } catch (err) {
    items.push({ id: "mirror_node", label: "Mirror Node REST API", status: "FAIL", detail: err instanceof Error ? err.message : String(err) });
  }

  // 11 & 12. Facilitator supported schemes & native HBAR asset support
  try {
    const res = await fetch(`${config.facilitatorUrl}/supported`, { signal: AbortSignal.timeout(4000) });
    const data = res.ok
      ? ((await res.json()) as { kinds?: Array<{ x402Version?: number; scheme?: string; network?: string; extra?: Record<string, unknown> }> })
      : {};
    const kinds = data.kinds ?? [];
    const matchesExactHedera = kinds.some((k) => k.scheme === "exact" && k.network === `hedera:${config.network}`);
    items.push({
      id: "facilitator",
      label: "x402 Facilitator & exact/hedera:testnet support",
      status: res.ok && matchesExactHedera ? "PASS" : "FAIL",
      detail: `${config.facilitatorUrl} HTTP ${res.status} kinds=${kinds.length} exactHedera=${matchesExactHedera}`,
    });
  } catch (err) {
    items.push({ id: "facilitator", label: "x402 Facilitator & exact/hedera:testnet support", status: "FAIL", detail: err instanceof Error ? err.message : String(err) });
  }

  // 13. AI Providers (Groq primary + Gemini fallback verified independently)
  const groqCfg = loadGroqProviderConfig();
  const geminiCfg = loadGeminiProviderConfig();
  if (opts.liveAiCheck) {
    const chain = await runAiProviderChainCheck({ groqConfig: groqCfg, geminiConfig: geminiCfg });
    items.push({
      id: "ai_primary_groq",
      label: "AI primary provider (Groq)",
      status: chain.primary.status,
      detail: `${chain.primary.provider}/${chain.primary.model ?? "unknown"} status=${chain.primary.status}${chain.primary.latencyMs ? ` (${chain.primary.latencyMs}ms)` : ""}${chain.primary.error ? ` err=${chain.primary.error}` : ""}`,
      nextAction: chain.primary.guidance,
    });
    items.push({
      id: "ai_fallback_gemini",
      label: "AI fallback provider (Gemini)",
      status: chain.fallback.status === "BLOCKED" ? "WARN" : chain.fallback.status,
      detail: `${chain.fallback.provider}/${chain.fallback.model ?? "unknown"} status=${chain.fallback.status}${chain.fallback.latencyMs ? ` (${chain.fallback.latencyMs}ms)` : ""}${chain.fallback.error ? ` err=${chain.fallback.error}` : ""}`,
      nextAction: chain.fallback.guidance,
    });
  } else {
    items.push({
      id: "ai_primary_groq",
      label: "AI primary provider (Groq)",
      status: groqCfg ? "WARN" : "BLOCKED",
      detail: groqCfg ? `Configured groq (${groqCfg.model}); run \`npm --workspace services run ai:check\` to verify live` : "GROQ_API_KEY missing",
      nextAction: groqCfg ? undefined : "Set GROQ_API_KEY in local .env",
    });
    items.push({
      id: "ai_fallback_gemini",
      label: "AI fallback provider (Gemini)",
      status: geminiCfg ? "WARN" : "WARN",
      detail: geminiCfg ? `Configured gemini (${geminiCfg.model}); run \`npm --workspace services run ai:check\` to verify live` : "GEMINI_API_KEY not configured (optional fallback)",
    });
  }

  // 14 & 15. CommonPool artifact & bytecode size
  const artifactPath = resolve(rootDir, "contracts/out/CommonPool.sol/CommonPool.json");
  if (existsSync(artifactPath)) {
    const art = JSON.parse(readFileSync(artifactPath, "utf8")) as { bytecode: { object: string }; deployedBytecode: { object: string } };
    const initBytes = (art.bytecode.object.length - 2) / 2;
    const runtimeBytes = (art.deployedBytecode.object.length - 2) / 2;
    const ok = initBytes > 0 && runtimeBytes > 0 && runtimeBytes <= 24_576;
    items.push({
      id: "contract_artifact",
      label: "CommonPool artifact & bytecode size",
      status: ok ? "PASS" : "FAIL",
      detail: `init=${initBytes}B runtime=${runtimeBytes}B (limit 24576B)`,
    });
  } else {
    items.push({
      id: "contract_artifact",
      label: "CommonPool artifact & bytecode size",
      status: "BLOCKED",
      detail: "contracts/out/CommonPool.sol/CommonPool.json not found",
      nextAction: "Run `cd contracts && forge build`",
    });
  }

  // 16. HCS Topic
  const topicId = getEnvOrFile("HCS_TOPIC_ID", fileMap);
  items.push({
    id: "hcs_topic",
    label: "HCS topic configuration",
    status: isConfiguredEnvValue(topicId) && /^\d+\.\d+\.\d+$/.test(topicId.trim()) ? "PASS" : "BLOCKED",
    detail: isConfiguredEnvValue(topicId) ? `HCS_TOPIC_ID=${topicId.trim()}` : "HCS_TOPIC_ID unset",
    nextAction: isConfiguredEnvValue(topicId) ? undefined : "Run `npm --workspace services run topic`",
  });

  // 17. Pool deployment
  const poolAddr = getEnvOrFile("POOL_ADDRESS", fileMap);
  let poolDeployed = false;
  if (isConfiguredEnvValue(poolAddr) && /^0x[0-9a-fA-F]{40}$/.test(poolAddr.trim()) && rpcOk) {
    const code = await publicClient.getCode({ address: poolAddr.trim() as `0x${string}` }).catch(() => undefined);
    poolDeployed = Boolean(code && code !== "0x");
  }
  items.push({
    id: "pool_deployment",
    label: "CommonPool deployment",
    status: poolDeployed ? "PASS" : "BLOCKED",
    detail: poolDeployed ? `Deployed at ${poolAddr}` : `No verified deployment at ${poolAddr || "(unset)"}`,
    nextAction: poolDeployed ? undefined : "Run `npm --workspace services run deploy`",
  });

  // 18. Persistent storage writability
  const statePath = resolveStateFile();
  let storageOk = false;
  try {
    mkdirSync(dirname(statePath), { recursive: true });
    accessSync(dirname(statePath), constants.W_OK);
    storageOk = true;
  } catch {
    storageOk = false;
  }
  items.push({
    id: "storage",
    label: "Local persistent storage",
    status: storageOk ? "PASS" : "FAIL",
    detail: `stateFile=${statePath} writable=${storageOk}`,
  });

  // 19 & 20. Score API & Public URL
  const scoreConfigured =
    isConfiguredEnvValue(getEnvOrFile("SCORE_ACCOUNT_ID", fileMap)) &&
    isConfiguredEnvValue(getEnvOrFile("SCORE_PRIVATE_KEY", fileMap)) &&
    poolDeployed;
  items.push({
    id: "score_api",
    label: "Score API readiness",
    status: scoreConfigured ? "PASS" : "BLOCKED",
    detail: scoreConfigured ? "Credentials + POOL_ADDRESS ready for `npm --workspace services run start:score`" : "Requires provisioned SCORE_* and POOL_ADDRESS",
  });

  const scoreUrl = getEnvOrFile("SCORE_URL", fileMap);
  items.push({
    id: "public_url",
    label: "Public Score endpoint (SCORE_URL)",
    status: isConfiguredEnvValue(scoreUrl) ? "PASS" : "WARN",
    detail: isConfiguredEnvValue(scoreUrl) ? scoreUrl! : "Not set (optional temporary tunnel: `cloudflared tunnel --url http://localhost:4024`)",
  });

  // 21 & 22. Optional ENS & Bloxchain
  const ensResolver = getEnvOrFile("ENS_RESOLVER_ADDRESS", fileMap);
  items.push({
    id: "ens_optional",
    label: "ENS configuration (optional)",
    status: isConfiguredEnvValue(ensResolver) ? "PASS" : "WARN",
    detail: isConfiguredEnvValue(ensResolver) ? `ENS_RESOLVER_ADDRESS=${ensResolver}` : "Not configured (optional for Hedera-only path)",
  });
  const bloxAccount = getEnvOrFile("BLOXCHAIN_ACCOUNT_ADDRESS", fileMap);
  items.push({
    id: "bloxchain_optional",
    label: "ParticleCS / Bloxchain (optional)",
    status: isConfiguredEnvValue(bloxAccount) ? "PASS" : "WARN",
    detail: isConfiguredEnvValue(bloxAccount) ? `BLOXCHAIN_ACCOUNT_ADDRESS=${bloxAccount}` : "Not configured (optional for Hedera-only path)",
  });

  const firstBlocker = items.find((i) => i.status === "FAIL" || i.status === "BLOCKED");
  return {
    overallReady: !firstBlocker,
    items,
    nextAction: firstBlocker?.nextAction ?? "Ready for live demo & workflow: `npm --workspace services run workflow echo`",
  };
}

function parseHbar(val: string): bigint {
  return BigInt(val) * 100_000_000n;
}

async function main() {
  const args = process.argv.slice(2);
  const report = await runDoctor({ liveAiCheck: args.includes("--ai") });
  console.log("=== Common 2.0 Deployment Doctor ===");
  for (const item of report.items) {
    console.log(`${item.status.padEnd(7)}  ${item.label}: ${item.detail}`);
    if (item.nextAction && item.status !== "PASS") {
      console.log(`         action -> ${item.nextAction}`);
    }
  }
  console.log(`\nOverall live readiness: ${report.overallReady ? "READY" : "BLOCKED / ACTION NEEDED"}`);
  console.log(`Immediate next action:  ${report.nextAction}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
