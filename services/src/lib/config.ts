import "dotenv/config";
import { privateKeyToAccount } from "viem/accounts";

function required(name: string): string {
  const v = process.env[name];
  if (!v || v.includes("xxxxx") || v === "0x...") {
    throw new Error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
  }
  return v;
}

function optional(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

function isConfiguredValue(v?: string): v is string {
  return Boolean(v && !v.includes("xxxxx") && v !== "0x...");
}

export const config = {
  network: optional("HEDERA_NETWORK", "testnet"),
  rpcUrl: optional("HEDERA_RPC_URL", "https://testnet.hashio.io/api"),
  mirrorUrl: optional("HEDERA_MIRROR_URL", "https://testnet.mirrornode.hedera.com"),
  facilitatorUrl: optional("FACILITATOR_URL", "https://api.testnet.blocky402.com"),
  facilitatorFallbackUrl: optional("FACILITATOR_FALLBACK_URL", "https://x402.org/facilitator"),
  priceTinybar: optional("SERVICE_PRICE_TINYBAR", "100000"),
  contributionBps: Number(optional("CONTRIBUTION_BPS", "1000")),
  poolAddress: (process.env.POOL_ADDRESS || "0x0000000000000000000000000000000000000000") as `0x${string}`,
  hcsTopicId: process.env.HCS_TOPIC_ID || "",
  sepoliaRpcUrl: optional("SEPOLIA_RPC_URL", "https://ethereum-sepolia-rpc.publicnode.com"),
  ensParent: optional("ENS_PARENT", "common.eth"),
};

export type AgentName = "atlas" | "echo" | "nova";

export interface AgentConfig {
  name: AgentName;
  accountId: string;
  privateKey: `0x${string}`;
  port: number;
  path: string;
  description: string;
  upgradeRoi: number;
}

function agent(name: AgentName, port: number, path: string, description: string, upgradeRoi: number): AgentConfig {
  const upper = name.toUpperCase();
  return {
    name,
    accountId: required(`${upper}_ACCOUNT_ID`),
    privateKey: required(`${upper}_PRIVATE_KEY`) as `0x${string}`,
    port,
    path,
    description,
    upgradeRoi,
  };
}

export function loadAgent(name: AgentName): AgentConfig {
  const table: Record<AgentName, [number, string, string, number]> = {
    atlas: [4021, "/price", "HBAR price feed", 1.6],
    echo: [4022, "/sentiment", "Market sentiment score", 1.3],
    nova: [4023, "/risk", "Risk band for an asset", 1.9],
  };
  const [port, path, description, upgradeRoi] = table[name];
  return agent(name, port, path, description, upgradeRoi);
}

export function loadAgents(): AgentConfig[] {
  return [loadAgent("atlas"), loadAgent("echo"), loadAgent("nova")];
}

export function loadOwner() {
  return {
    accountId: required("OWNER_ACCOUNT_ID"),
    privateKey: required("OWNER_PRIVATE_KEY") as `0x${string}`,
  };
}

export function loadScoreAgent() {
  return {
    name: "score",
    accountId: required("SCORE_ACCOUNT_ID"),
    privateKey: required("SCORE_PRIVATE_KEY") as `0x${string}`,
    port: Number(optional("PORT", optional("SCORE_PORT", "4024"))),
  };
}

/** Signer rotation: comma-separated keys, the first is active. */
export function loadScoreSigners(): `0x${string}`[] {
  const raw = process.env.SCORE_SIGNER_KEYS || process.env.SCORE_PRIVATE_KEY || "";
  const keys = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s) => s !== "0x...");
  if (keys.length === 0) throw new Error("SCORE_SIGNER_KEYS or SCORE_PRIVATE_KEY required");
  return keys as `0x${string}`[];
}

export function loadExternalBuyer() {
  const accountId = process.env.EXTERNAL_BUYER_ACCOUNT_ID;
  const privateKey = process.env.EXTERNAL_BUYER_PRIVATE_KEY;
  if (isConfiguredValue(accountId) && isConfiguredValue(privateKey)) {
    return { accountId, privateKey: privateKey as `0x${string}`, isExplicitExternal: true };
  }
  const fallback = loadBuyer();
  return { ...fallback, isExplicitExternal: false };
}

export function loadBuyer() {
  return {
    accountId: required("BUYER_ACCOUNT_ID"),
    privateKey: required("BUYER_PRIVATE_KEY") as `0x${string}`,
  };
}

export function requirePool(): `0x${string}` {
  const addr = required("POOL_ADDRESS");
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) {
    throw new Error(`Invalid POOL_ADDRESS format: ${addr}`);
  }
  return addr as `0x${string}`;
}

/**
 * Known builder account IDs and EVM addresses configured in this environment.
 * Used conservatively to prevent misclassifying internal builder payments as independent external revenue.
 */
export function loadKnownBuilderIdentities(): Set<string> {
  const ids = new Set<string>();
  const prefixes = ["OWNER", "BUYER", "ATLAS", "ECHO", "NOVA", "SCORE"];
  for (const prefix of prefixes) {
    const acc = process.env[`${prefix}_ACCOUNT_ID`];
    if (isConfiguredValue(acc)) ids.add(acc.toLowerCase());
    const pk = process.env[`${prefix}_PRIVATE_KEY`];
    if (isConfiguredValue(pk) && /^0x[0-9a-fA-F]{64}$/.test(pk)) {
      ids.add(privateKeyToAccount(pk as `0x${string}`).address.toLowerCase());
    }
  }
  return ids;
}

/**
 * Counterparty Hedera account IDs or EVM addresses independently verified as external customers.
 * Unknown wallets not in this set and not in builder identities are treated as external_unverified.
 */
export function loadVerifiedExternalPayers(): Set<string> {
  const raw = process.env.VERIFIED_EXTERNAL_PAYERS || "";
  const ids = new Set<string>();
  for (const item of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    if (isConfiguredValue(item)) ids.add(item.toLowerCase());
  }
  return ids;
}

export type AiProviderKind = "openai" | "gemini" | "anthropic" | "none";

export interface AiProviderConfig {
  provider: AiProviderKind;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

/**
 * Inspect environment credentials for optional AI financial proposal generation.
 * Never logs or returns secret values outside in-memory provider configuration.
 */
export function loadAiProviderConfig(): AiProviderConfig {
  const forced = (process.env.AI_PROVIDER || "").toLowerCase();
  if ((forced === "openai" || (!forced && isConfiguredValue(process.env.OPENAI_API_KEY))) && isConfiguredValue(process.env.OPENAI_API_KEY)) {
    return {
      provider: "openai",
      apiKey: process.env.OPENAI_API_KEY,
      baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
    };
  }
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if ((forced === "gemini" || (!forced && isConfiguredValue(geminiKey))) && isConfiguredValue(geminiKey)) {
    return {
      provider: "gemini",
      apiKey: geminiKey,
      baseUrl: process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta",
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    };
  }
  const anthropicKey = process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.AI_GATEWAY_API_KEY;
  if ((forced === "anthropic" || (!forced && isConfiguredValue(anthropicKey))) && isConfiguredValue(anthropicKey)) {
    return {
      provider: "anthropic",
      apiKey: anthropicKey,
      baseUrl: process.env.ANTHROPIC_BASE_URL || process.env.AI_GATEWAY_URL || "https://api.anthropic.com",
      model: process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest",
    };
  }
  return { provider: "none" };
}

/** Validate only the environment variables needed for a given standalone role. */
export function validateServiceEnv(role: "score" | "deploy" | "agents" | "topic"): void {
  if (role === "score") {
    loadScoreAgent();
    loadScoreSigners();
    requirePool();
    return;
  }
  if (role === "deploy" || role === "topic") {
    loadOwner();
    return;
  }
  loadOwner();
  loadAgents();
  requirePool();
}
