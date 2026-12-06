import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  loadAiProviderConfig,
  loadGeminiProviderConfig,
  loadGroqProviderConfig,
  type AiProviderConfig,
} from "./lib/config.js";
import { createEnvModelAdapter, type ModelAdapter } from "./lib/ai-decision.js";
import { validateProposalSchema } from "./lib/risk.js";

export interface AiCheckResult {
  role?: "primary" | "fallback";
  status: "PASS" | "BLOCKED" | "FAIL";
  provider: string;
  model: string | null;
  latencyMs?: number;
  proposedAction?: string;
  error?: string;
  guidance?: string;
}

export interface AiChainCheckResult {
  overallStatus: "PASS" | "DEGRADED_FALLBACK_ONLY" | "BLOCKED" | "FAIL";
  activeProvider: string | null;
  primary: AiCheckResult;
  fallback: AiCheckResult;
}

export async function runAiProviderCheck(opts: {
  providerConfig?: AiProviderConfig;
  adapter?: ModelAdapter | null;
  role?: "primary" | "fallback";
} = {}): Promise<AiCheckResult> {
  const cfg = opts.providerConfig ?? loadAiProviderConfig();
  if (cfg.provider === "none" && !opts.adapter) {
    return {
      role: opts.role,
      status: "BLOCKED",
      provider: "none",
      model: null,
      error: "No explicit application AI provider key configured (GROQ_API_KEY or GEMINI_API_KEY).",
      guidance: "Set GROQ_API_KEY (primary) and GEMINI_API_KEY (fallback) in local .env.",
    };
  }

  const adapter = opts.adapter ?? createEnvModelAdapter(cfg);
  if (!adapter) {
    return {
      role: opts.role,
      status: "BLOCKED",
      provider: cfg.provider,
      model: cfg.model ?? null,
      error: `Missing API key for ${cfg.provider}.`,
    };
  }

  const nowUnix = Math.floor(Date.now() / 1000);
  const systemPrompt = [
    "You are an autonomous credit union treasury evaluator.",
    "Return ONLY valid JSON matching:",
    '{"decisionId":"string","action":"BORROW|REPAY|BID|CONTRIBUTE|WITHDRAW|HOLD|REJECT_OPPORTUNITY","amountTinybars":"decimal integer string","targetId":"optional string","expectedBenefitTinybars":"signed integer string","riskClassification":"low|moderate|elevated|unacceptable","justification":"concise string <=200 chars","expiresAt":1234567890,"inputRefs":["string"]}',
  ].join("\n");

  const userPrompt = JSON.stringify({
    task: "ai_check_smoke_test",
    nowUnix,
    expiresAt: nowUnix + 300,
    treasury: { spendableLiquidityTinybars: "800000", essentialReserveTinybars: "200000", hasActiveAdvance: false, onchainScore: 680 },
    opportunity: { opportunityId: "smoke-opp-1", expectedPaymentTinybars: "2500000", requiredWorkingCapitalTinybars: "1050000", shortfallTinybars: "250000" },
  });

  const t0 = Date.now();
  try {
    const res = await adapter.propose(systemPrompt, userPrompt);
    const latencyMs = Date.now() - t0;
    const trimmed = res.rawText.trim();
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const parsed = JSON.parse(fenced ? fenced[1].trim() : trimmed) as unknown;
    const schema = validateProposalSchema(parsed);
    if (!schema.ok) {
      return {
        role: opts.role,
        status: "FAIL",
        provider: res.provider,
        model: res.model,
        latencyMs,
        error: `Model responded with invalid schema: ${schema.error}`,
        guidance: "Verify chosen model supports JSON responses (`GROQ_MODEL` or `GEMINI_MODEL`).",
      };
    }
    return {
      role: opts.role,
      status: "PASS",
      provider: res.provider,
      model: res.model,
      latencyMs,
      proposedAction: schema.proposal.action,
    };
  } catch (err) {
    const latencyMs = Date.now() - t0;
    const message = err instanceof Error ? err.message : String(err);
    const guidance = message.includes("401") || message.includes("403")
      ? "Authentication failed — check API key in local .env."
      : message.includes("429")
        ? "Quota or rate limit exceeded on configured AI provider."
        : message.includes("404")
          ? "Configured model ID not found — verify GROQ_MODEL / GEMINI_MODEL."
          : "Network or timeout error reaching AI endpoint.";
    return {
      role: opts.role,
      status: "FAIL",
      provider: cfg.provider,
      model: cfg.model ?? null,
      latencyMs,
      error: message,
      guidance,
    };
  }
}

export async function runAiProviderChainCheck(opts: {
  groqConfig?: AiProviderConfig | null;
  geminiConfig?: AiProviderConfig | null;
  groqAdapter?: ModelAdapter | null;
  geminiAdapter?: ModelAdapter | null;
} = {}): Promise<AiChainCheckResult> {
  const groqCfg = opts.groqConfig === undefined ? loadGroqProviderConfig() : opts.groqConfig;
  const geminiCfg = opts.geminiConfig === undefined ? loadGeminiProviderConfig() : opts.geminiConfig;

  const [primary, fallback] = await Promise.all([
    groqCfg || opts.groqAdapter
      ? runAiProviderCheck({
          providerConfig: groqCfg ?? { provider: "groq", model: "unknown" },
          adapter: opts.groqAdapter,
          role: "primary",
        })
      : Promise.resolve<AiCheckResult>({
          role: "primary",
          status: "BLOCKED",
          provider: "groq",
          model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
          error: "GROQ_API_KEY not configured",
          guidance: "Add GROQ_API_KEY to local .env (https://console.groq.com/keys).",
        }),
    geminiCfg || opts.geminiAdapter
      ? runAiProviderCheck({
          providerConfig: geminiCfg ?? { provider: "gemini", model: "unknown" },
          adapter: opts.geminiAdapter,
          role: "fallback",
        })
      : Promise.resolve<AiCheckResult>({
          role: "fallback",
          status: "BLOCKED",
          provider: "gemini",
          model: process.env.GEMINI_MODEL || "gemini-3.1-flash-lite",
          error: "GEMINI_API_KEY not configured",
          guidance: "Add GEMINI_API_KEY to local .env (https://aistudio.google.com/apikey).",
        }),
  ]);

  let overallStatus: AiChainCheckResult["overallStatus"] = "FAIL";
  let activeProvider: string | null = null;
  if (primary.status === "PASS") {
    overallStatus = "PASS";
    activeProvider = `${primary.provider}/${primary.model}`;
  } else if (fallback.status === "PASS") {
    overallStatus = "DEGRADED_FALLBACK_ONLY";
    activeProvider = `${fallback.provider}/${fallback.model}`;
  } else if (primary.status === "BLOCKED" && fallback.status === "BLOCKED") {
    overallStatus = "BLOCKED";
  }

  return { overallStatus, activeProvider, primary, fallback };
}

async function main() {
  const res = await runAiProviderChainCheck();
  console.log("=== Common 2.0 AI Provider Check (Groq Primary + Gemini Fallback) ===");
  console.log(JSON.stringify(res, null, 2));
  if (res.overallStatus !== "PASS" && res.overallStatus !== "DEGRADED_FALLBACK_ONLY") {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
