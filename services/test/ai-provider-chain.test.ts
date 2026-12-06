import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { privateKeyToAccount } from "viem/accounts";
import { loadAiProviderChain } from "../src/lib/config.js";
import { DurableStore } from "../src/lib/store.js";
import { proposeAndValidateFinancialDecision, type ModelAdapter } from "../src/lib/ai-decision.js";
import type { TreasurySnapshot } from "../src/lib/treasury.js";
import type { FinancialOpportunity } from "../src/lib/opportunity.js";
import { runAiProviderChainCheck } from "../src/ai-check.js";

const NOW = 1_800_000_000;
const ECHO_ADDR = privateKeyToAccount(("0x" + "22".repeat(32)) as `0x${string}`).address;

function makeTempStore() {
  const dir = mkdtempSync(join(tmpdir(), "common-ai-chain-"));
  const store = new DurableStore(join(dir, "state.json"));
  return { store, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

function makeTreasury(): TreasurySnapshot {
  return {
    agent: "echo",
    address: ECHO_ADDR,
    strategy: "growth",
    capturedAt: NOW * 1000,
    walletBalanceTinybars: 1_000_000n,
    essentialReserveTinybars: 200_000n,
    spendableLiquidityTinybars: 800_000n,
    outstandingPrincipalTinybars: 0n,
    outstandingFeesTinybars: 0n,
    totalDebtOwedTinybars: 0n,
    upcomingRepaymentTinybars: 0n,
    advanceDueAt: 0,
    hasActiveAdvance: false,
    delinquent: false,
    verifiedExternalRevenueTinybars: 2_000_000n,
    unverifiedExternalRevenueTinybars: 0n,
    internalRevenueTinybars: 0n,
    settledRevenueTinybars: 2_000_000n,
    operatingExpensesTinybars: 200_000n,
    netOperatingProfitTinybars: 1_800_000n,
    verifiedNetProfitTinybars: 1_800_000n,
    poolContributionsConfirmedTinybars: 200_000n,
    poolContributionObligationTinybars: 0n,
    onchainCreditScore: 680,
    onchainMaxAdvanceTinybars: 3_000_000n,
    advanceFeeBps: 600,
    repaymentsCount: 2,
    advancesTakenCount: 2,
    onchainContributedTinybars: 2_000_000n,
    onchainReceivedTinybars: 0n,
    poolPotTinybars: 10_000_000n,
    poolLendableLiquidityTinybars: 8_000_000n,
    poolRemainingCapacityTinybars: 5_000_000n,
    auction: {
      round: 2n,
      auctionId: 2n,
      open: false,
      commitEndsAt: 0n,
      revealEndsAt: 0n,
      winner: "0x0000000000000000000000000000000000000000",
      discountBps: 0,
      pendingPayoutTinybars: 0n,
      hasWon: false,
      memberActive: true,
    },
    pendingOperationIds: [],
  };
}

function makeOpp(): FinancialOpportunity {
  return {
    opportunityId: "opp-chain-1",
    customer: "0.0.8888",
    customerTrust: "verified_external_commitment",
    paymentCommitment: "confirmed_escrow",
    serviceRequired: "credit-evaluation",
    expectedPaymentTinybars: 2_500_000n,
    inputs: [{ name: "risk", provider: "nova", priceTinybars: 1_000_000n, priceConfidence: "confirmed" }],
    expectedTxOverheadTinybars: 50_000n,
    deadlineUnix: NOW + 3600,
    paymentTerms: "x402_immediate",
    deliveryRiskBps: 200,
    collectionRiskBps: 200,
  };
}

function validProposalJson(decisionId: string): string {
  return JSON.stringify({
    decisionId,
    action: "BORROW",
    amountTinybars: "250000",
    targetId: "opp-chain-1",
    expectedBenefitTinybars: "1200000",
    riskClassification: "low",
    justification: "Shortfall borrow justified by confirmed margin.",
    expiresAt: NOW + 300,
    inputRefs: ["opp-chain-1"],
  });
}

test("loadAiProviderChain orders Groq primary before Gemini fallback and ignores coding tokens", () => {
  const backup = { ...process.env };
  try {
    delete process.env.AI_PROVIDER;
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_AUTH_TOKEN = "ignore-me";
    process.env.GROQ_API_KEY = "gsk_test_primary";
    process.env.GROQ_MODEL = "openai/gpt-oss-120b";
    process.env.GEMINI_API_KEY = "AIza_test_fallback";
    process.env.GEMINI_MODEL = "gemini-3.1-flash-lite";

    const chain = loadAiProviderChain();
    assert.equal(chain.length, 2);
    assert.equal(chain[0]?.provider, "groq");
    assert.equal(chain[0]?.model, "openai/gpt-oss-120b");
    assert.equal(chain[1]?.provider, "gemini");
    assert.equal(chain[1]?.model, "gemini-3.1-flash-lite");
  } finally {
    process.env = backup;
  }
});

test("primary Groq success records provider, model, latencyMs, and ai_model without invoking Gemini", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    let geminiCalls = 0;
    const groq: ModelAdapter = {
      providerLabel: "groq",
      propose: async () => ({
        rawText: validProposalJson("groq-ok-1"),
        provider: "groq",
        model: "openai/gpt-oss-120b",
      }),
    };
    const gemini: ModelAdapter = {
      providerLabel: "gemini",
      propose: async () => {
        geminiCalls += 1;
        return { rawText: validProposalJson("gemini-unused"), provider: "gemini", model: "gemini-3.1-flash-lite" };
      },
    };

    const res = await proposeAndValidateFinancialDecision(
      { treasury: makeTreasury(), opportunities: [makeOpp()], nowUnix: NOW },
      { store, adapters: [groq, gemini] },
    );

    assert.equal(geminiCalls, 0);
    assert.equal(res.decisionSource, "ai_model");
    assert.equal(res.provider, "groq");
    assert.equal(res.model, "openai/gpt-oss-120b");
    assert.equal(typeof res.latencyMs, "number");
    assert.equal(res.fallbackReason, undefined);
    assert.equal(res.enforcement.approved, true);

    const saved = store.getDecisions("echo")[0];
    assert.equal(saved?.provider, "groq");
    assert.equal(saved?.model, "openai/gpt-oss-120b");
    assert.equal(saved?.fallbackReason, undefined);
  } finally {
    cleanup();
  }
});

test("Groq failure (401/429/timeout/malformed) fails over to Gemini and logs fallback telemetry", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    const errors = [
      async () => { throw new Error("groq API HTTP 401"); },
      async () => { throw new Error("groq API HTTP 429"); },
      async () => { throw new Error("The operation was aborted due to timeout"); },
      async () => ({ rawText: "{not valid json", provider: "groq", model: "openai/gpt-oss-120b" }),
    ];

    for (let i = 0; i < errors.length; i++) {
      const groq: ModelAdapter = { providerLabel: "groq", propose: errors[i] };
      const gemini: ModelAdapter = {
        providerLabel: "gemini",
        propose: async () => ({
          rawText: validProposalJson(`gemini-fb-${i}`),
          provider: "gemini",
          model: "gemini-3.1-flash-lite",
        }),
      };

      const res = await proposeAndValidateFinancialDecision(
        { treasury: makeTreasury(), opportunities: [makeOpp()], nowUnix: NOW },
        { store, adapters: [groq, gemini] },
      );

      assert.equal(res.decisionSource, "ai_model");
      assert.equal(res.provider, "gemini");
      assert.equal(res.model, "gemini-3.1-flash-lite");
      assert.ok(res.fallbackReason && res.fallbackReason.includes("groq"));
      assert.equal(res.enforcement.approved, true);

      const ledgerEntry = store.read().ledgerOutbox.find((e) => e.eventId === `decision:gemini-fb-${i}`);
      assert.equal(ledgerEntry?.details?.provider, "gemini");
      assert.equal(ledgerEntry?.details?.decisionSource, "ai_model");
      assert.ok(String(ledgerEntry?.details?.fallbackReason).includes("groq"));
    }
  } finally {
    cleanup();
  }
});

test("both Groq and Gemini failures trigger explicit deterministic_fallback with combined reasons", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    const groq: ModelAdapter = {
      providerLabel: "groq",
      propose: async () => { throw new Error("groq API HTTP 503"); },
    };
    const gemini: ModelAdapter = {
      providerLabel: "gemini",
      propose: async () => ({
        rawText: JSON.stringify({ action: "BORROW", badSchema: true }),
        provider: "gemini",
        model: "gemini-3.1-flash-lite",
      }),
    };

    const res = await proposeAndValidateFinancialDecision(
      { treasury: makeTreasury(), opportunities: [makeOpp()], nowUnix: NOW },
      { store, adapters: [groq, gemini] },
    );

    assert.equal(res.decisionSource, "deterministic_fallback");
    assert.equal(res.provider, undefined);
    assert.ok(res.fallbackReason?.includes("groq"));
    assert.ok(res.fallbackReason?.includes("gemini"));
    assert.equal(res.enforcement.approved, true);
    assert.equal(res.enforcement.finalAction, "BORROW");

    const saved = store.getDecisions("echo")[0];
    assert.equal(saved?.decisionSource, "deterministic_fallback");
    assert.ok(saved?.fallbackReason?.includes("gemini"));
  } finally {
    cleanup();
  }
});

test("runAiProviderChainCheck reports independent status for Groq primary and Gemini fallback", async () => {
  const now = Math.floor(Date.now() / 1000);
  const okAdapter = (provider: string, model: string): ModelAdapter => ({
    providerLabel: provider,
    propose: async () => ({
      rawText: JSON.stringify({
        decisionId: `smoke-${provider}`,
        action: "REJECT_OPPORTUNITY",
        amountTinybars: "0",
        targetId: "smoke-opp-1",
        expectedBenefitTinybars: "0",
        riskClassification: "low",
        justification: "Smoke test valid JSON.",
        expiresAt: now + 300,
        inputRefs: ["smoke-opp-1"],
      }),
      provider,
      model,
    }),
  });

  // Primary FAIL, Fallback PASS -> DEGRADED_FALLBACK_ONLY
  const degraded = await runAiProviderChainCheck({
    groqConfig: { provider: "groq", apiKey: "k", model: "openai/gpt-oss-120b" },
    geminiConfig: { provider: "gemini", apiKey: "k", model: "gemini-3.1-flash-lite" },
    groqAdapter: { providerLabel: "groq", propose: async () => { throw new Error("groq API HTTP 429"); } },
    geminiAdapter: okAdapter("gemini", "gemini-3.1-flash-lite"),
  });
  assert.equal(degraded.overallStatus, "DEGRADED_FALLBACK_ONLY");
  assert.equal(degraded.primary.status, "FAIL");
  assert.equal(degraded.fallback.status, "PASS");
  assert.equal(degraded.activeProvider, "gemini/gemini-3.1-flash-lite");

  // Both PASS -> PASS with Groq active
  const bothOk = await runAiProviderChainCheck({
    groqConfig: { provider: "groq", apiKey: "k", model: "openai/gpt-oss-120b" },
    geminiConfig: { provider: "gemini", apiKey: "k", model: "gemini-3.1-flash-lite" },
    groqAdapter: okAdapter("groq", "openai/gpt-oss-120b"),
    geminiAdapter: okAdapter("gemini", "gemini-3.1-flash-lite"),
  });
  assert.equal(bothOk.overallStatus, "PASS");
  assert.equal(bothOk.activeProvider, "groq/openai/gpt-oss-120b");
});
