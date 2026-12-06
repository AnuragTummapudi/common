import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import { loadAiProviderChain, loadGeminiProviderConfig, loadGroqProviderConfig } from "./lib/config.js";
import {
  checkGitignoreCoverage,
  ensureEnvFile,
  isConfiguredEnvValue,
  readEnvMap,
  resolveEnvPath,
  resolveExampleEnvPath,
  resolveRepoRoot,
} from "./lib/env-file.js";

export interface EnvVarCheck {
  name: string;
  configured: boolean;
  category: "mandatory_initial" | "auto_provisioned" | "deployment_output" | "optional";
  howToGet: string;
}

export interface SetupReport {
  mode: "dry_run" | "write";
  envPath: string;
  envExists: boolean;
  envCreated: boolean;
  permissionsRestricted: boolean;
  gitignoreOk: boolean;
  gitignoreMissing: string[];
  aiProvider: string;
  aiModel: string | null;
  readyForProvision: boolean;
  readyForAiCheck: boolean;
  checks: EnvVarCheck[];
  nextCommands: string[];
}

function isConfigured(name: string, fileMap: Record<string, string>): boolean {
  return isConfiguredEnvValue(process.env[name]) || isConfiguredEnvValue(fileMap[name]);
}

function isValidHexKey(name: string, fileMap: Record<string, string>): boolean {
  const val = process.env[name] || fileMap[name] || "";
  return isConfiguredEnvValue(val) && /^(0x)?[0-9a-fA-F]{64}$/.test(val.trim());
}

/**
 * Inspect setup state and optionally initialize `.env` from `.env.example`.
 * Never prints secret values. Never sends blockchain or external transactions.
 */
export function inspectAndPrepareSetup(opts: {
  write?: boolean;
  envPath?: string;
  templatePath?: string;
  rootDir?: string;
} = {}): SetupReport {
  const rootDir = opts.rootDir ?? resolveRepoRoot();
  const envPath = opts.envPath ?? resolveEnvPath(rootDir);
  const templatePath = opts.templatePath ?? resolveExampleEnvPath(rootDir);
  const dryRun = !opts.write;

  const envRes = ensureEnvFile({ envPath, templatePath, dryRun });
  const envExists = existsSync(envPath);
  const fileMap = readEnvMap(envPath);
  const gitignore = checkGitignoreCoverage(rootDir);
  const chain = loadAiProviderChain();
  const ai = chain[0] ?? { provider: "none", model: null };
  const hasGroq = Boolean(loadGroqProviderConfig());
  const hasGemini = Boolean(loadGeminiProviderConfig());

  const checks: EnvVarCheck[] = [
    {
      name: "OWNER_ACCOUNT_ID",
      configured: isConfigured("OWNER_ACCOUNT_ID", fileMap) && /^\d+\.\d+\.\d+$/.test((process.env.OWNER_ACCOUNT_ID || fileMap.OWNER_ACCOUNT_ID || "").trim()),
      category: "mandatory_initial",
      howToGet: "Hedera Testnet Portal (https://portal.hedera.com/) — create/copy ECDSA account ID (0.0.xxxxx)",
    },
    {
      name: "OWNER_PRIVATE_KEY",
      configured: isValidHexKey("OWNER_PRIVATE_KEY", fileMap),
      category: "mandatory_initial",
      howToGet: "Hedera Testnet Portal — copy HEX Encoded ECDSA Private Key into local .env (never paste in chat)",
    },
    {
      name: "GROQ_API_KEY (primary AI provider)",
      configured: hasGroq,
      category: "mandatory_initial",
      howToGet: "Set GROQ_API_KEY (https://console.groq.com/keys) and optional GROQ_MODEL=openai/gpt-oss-120b in local .env",
    },
    {
      name: "GEMINI_API_KEY (fallback AI provider)",
      configured: hasGemini,
      category: "optional",
      howToGet: "Set GEMINI_API_KEY (https://aistudio.google.com/apikey) and optional GEMINI_MODEL=gemini-3.1-flash-lite in local .env",
    },
    {
      name: "ATLAS_ACCOUNT_ID / ATLAS_PRIVATE_KEY",
      configured: isConfigured("ATLAS_ACCOUNT_ID", fileMap) && isValidHexKey("ATLAS_PRIVATE_KEY", fileMap),
      category: "auto_provisioned",
      howToGet: "Auto-created by `npm --workspace services run provision -- --execute`",
    },
    {
      name: "ECHO_ACCOUNT_ID / ECHO_PRIVATE_KEY",
      configured: isConfigured("ECHO_ACCOUNT_ID", fileMap) && isValidHexKey("ECHO_PRIVATE_KEY", fileMap),
      category: "auto_provisioned",
      howToGet: "Auto-created by `npm --workspace services run provision -- --execute`",
    },
    {
      name: "NOVA_ACCOUNT_ID / NOVA_PRIVATE_KEY",
      configured: isConfigured("NOVA_ACCOUNT_ID", fileMap) && isValidHexKey("NOVA_PRIVATE_KEY", fileMap),
      category: "auto_provisioned",
      howToGet: "Auto-created by `npm --workspace services run provision -- --execute`",
    },
    {
      name: "SCORE_ACCOUNT_ID / SCORE_PRIVATE_KEY",
      configured: isConfigured("SCORE_ACCOUNT_ID", fileMap) && isValidHexKey("SCORE_PRIVATE_KEY", fileMap),
      category: "auto_provisioned",
      howToGet: "Auto-created by `npm --workspace services run provision -- --execute`",
    },
    {
      name: "BUYER_ACCOUNT_ID / BUYER_PRIVATE_KEY",
      configured: isConfigured("BUYER_ACCOUNT_ID", fileMap) && isValidHexKey("BUYER_PRIVATE_KEY", fileMap),
      category: "auto_provisioned",
      howToGet: "Auto-created by `npm --workspace services run provision -- --execute`",
    },
    {
      name: "POOL_ADDRESS",
      configured: /^0x[0-9a-fA-F]{40}$/.test((process.env.POOL_ADDRESS || fileMap.POOL_ADDRESS || "").trim()),
      category: "deployment_output",
      howToGet: "Auto-populated by `npm --workspace services run deploy`",
    },
    {
      name: "HCS_TOPIC_ID",
      configured: /^\d+\.\d+\.\d+$/.test((process.env.HCS_TOPIC_ID || fileMap.HCS_TOPIC_ID || "").trim()),
      category: "deployment_output",
      howToGet: "Auto-populated by `npm --workspace services run topic`",
    },
    {
      name: "EXTERNAL_BUYER_ACCOUNT_ID (optional independent buyer)",
      configured: isConfigured("EXTERNAL_BUYER_ACCOUNT_ID", fileMap),
      category: "optional",
      howToGet: "External hackathon participant account (see docs/ONBOARDING.md)",
    },
    {
      name: "ENS_RESOLVER_ADDRESS (optional Sepolia ENS)",
      configured: /^0x[0-9a-fA-F]{40}$/.test((process.env.ENS_RESOLVER_ADDRESS || fileMap.ENS_RESOLVER_ADDRESS || "").trim()),
      category: "optional",
      howToGet: "Ethereum Sepolia ENS Permissioned Resolver (not required for Hedera workflow)",
    },
    {
      name: "BLOXCHAIN_ACCOUNT_ADDRESS (optional ParticleCS)",
      configured: /^0x[0-9a-fA-F]{40}$/.test((process.env.BLOXCHAIN_ACCOUNT_ADDRESS || fileMap.BLOXCHAIN_ACCOUNT_ADDRESS || "").trim()),
      category: "optional",
      howToGet: "Created by `npm --workspace services run committee` on Sepolia (not required for Hedera workflow)",
    },
  ];

  const ownerReady =
    checks.find((c) => c.name === "OWNER_ACCOUNT_ID")!.configured &&
    checks.find((c) => c.name === "OWNER_PRIVATE_KEY")!.configured;
  const aiReady = hasGroq || hasGemini || chain.length > 0;
  const agentsReady = checks.filter((c) => c.category === "auto_provisioned").every((c) => c.configured);

  const nextCommands: string[] = [];
  if (!envExists) {
    nextCommands.push("npm --workspace services run setup -- --write");
  }
  if (!ownerReady || !aiReady) {
    nextCommands.push("Edit local .env to set OWNER_ACCOUNT_ID, OWNER_PRIVATE_KEY, GROQ_API_KEY (primary), and GEMINI_API_KEY (fallback)");
  }
  if (!agentsReady) {
    nextCommands.push("npm --workspace services run provision   # dry-run first, then -- --execute");
  }
  nextCommands.push("npm --workspace services run ai:check");
  nextCommands.push("npm --workspace services run doctor");

  return {
    mode: dryRun ? "dry_run" : "write",
    envPath,
    envExists,
    envCreated: envRes.created,
    permissionsRestricted: envRes.permissionsRestricted,
    gitignoreOk: gitignore.ok,
    gitignoreMissing: gitignore.missingRules,
    aiProvider: ai.provider,
    aiModel: ai.model ?? null,
    readyForProvision: ownerReady,
    readyForAiCheck: aiReady,
    checks,
    nextCommands,
  };
}

function main() {
  const args = process.argv.slice(2);
  const write = args.includes("--write") || args.includes("--init");
  const report = inspectAndPrepareSetup({ write });

  console.log("=== Common 2.0 Guided Setup ===");
  console.log(`mode: ${report.mode} | envFile: ${report.envPath} (exists=${report.envExists}, created=${report.envCreated}, chmod600=${report.permissionsRestricted})`);
  console.log(`.gitignore safety: ${report.gitignoreOk ? "PASS (.env & services/data/ excluded)" : `WARN missing: ${report.gitignoreMissing.join(", ")}`}`);
  console.log(`AI provider: ${report.aiProvider}${report.aiModel ? ` (${report.aiModel})` : ""}\n`);

  for (const group of ["mandatory_initial", "auto_provisioned", "deployment_output", "optional"] as const) {
    console.log(`[${group}]`);
    for (const c of report.checks.filter((x) => x.category === group)) {
      console.log(`  ${c.configured ? "PASS" : group === "optional" ? "INFO" : "MISSING"}  ${c.name}`);
      if (!c.configured) {
        console.log(`         -> ${c.howToGet}`);
      }
    }
  }

  console.log("\nNext steps (run locally; never paste secrets into chat):");
  for (const cmd of report.nextCommands) {
    console.log(`  - ${cmd}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
