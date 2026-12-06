import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import express, { type Express, type RequestHandler } from "express";
import { privateKeyToAccount } from "viem/accounts";
import { config, loadScoreAgent, loadScoreSigners, validateServiceEnv } from "./lib/config.js";
import { makePaymentMiddleware, reconcilePendingSettlements } from "./lib/x402.js";
import {
  buildSupplementaryIntelligence,
  computeScore,
  signScore,
  type CounterpartyIntelligence,
  type ScoreReport,
} from "./lib/score.js";
import { DurableStore, defaultStore } from "./lib/store.js";
import { publicClient } from "./lib/hedera.js";
import { poolAddress } from "./lib/pool.js";
import { withRetry } from "./lib/transactions.js";
import { loadAiProviderChain, loadAiProviderConfig } from "./lib/config.js";
import { summarizeLedger } from "./lib/ledger.js";

interface CacheEntry {
  body: Record<string, unknown>;
  expires: number;
}

export interface ScoreAppDeps {
  issuerKeys: `0x${string}`[];
  accountId: string;
  privateKey: `0x${string}`;
  store?: DurableStore;
  computeScoreFn?: (address: `0x${string}`) => Promise<ScoreReport>;
  buildIntelligenceFn?: (report: ScoreReport) => Promise<CounterpartyIntelligence>;
  signScoreFn?: (
    report: ScoreReport,
    privateKey: `0x${string}`,
  ) => Promise<{ issuer: `0x${string}`; signature: `0x${string}` }>;
  checkReadyFn?: () => Promise<{ ok: boolean; detail?: string }>;
  paymentMiddleware?: RequestHandler;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  maxCacheEntries?: number;
  cacheTtlMs?: number;
  requestTimeoutMs?: number;
}

/**
 * Build the standalone Score API Express application.
 *
 * Payment-safe idempotency note:
 * - @x402/express settles valid 200 responses via the facilitator; invalid addresses (400)
 *   trigger cancellation without settlement.
 * - Because x402 payments are verified per request, cached responses are NEVER returned to
 *   unauthenticated callers and cache keys bind (network, path, normalizedAddress, authDigest,
 *   idempotencyKey). Confirmed revenue is recorded solely inside onAfterSettle, deduplicated
 *   by settled transaction ID.
 */
export async function createScoreApp(deps: ScoreAppDeps): Promise<Express> {
  const activeKey = deps.issuerKeys[0];
  const issuerAddresses = deps.issuerKeys.map((key) => privateKeyToAccount(key).address);
  const store = deps.store ?? defaultStore;
  const compute = deps.computeScoreFn ?? computeScore;
  const sign = deps.signScoreFn ?? signScore;
  const maxCache = deps.maxCacheEntries ?? 500;
  const ttlMs = deps.cacheTtlMs ?? 5 * 60 * 1000;
  const rateMax = deps.rateLimitMax ?? 120;
  const rateWindowMs = deps.rateLimitWindowMs ?? 60_000;
  const requestTimeoutMs = deps.requestTimeoutMs ?? 15_000;

  const app = express();
  app.disable("x-powered-by");

  const cache = new Map<string, CacheEntry>();
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();

  function pruneCache(now: number) {
    for (const [k, v] of cache.entries()) {
      if (v.expires <= now) cache.delete(k);
    }
    while (cache.size > maxCache) {
      const oldest = cache.keys().next().value;
      if (!oldest) break;
      cache.delete(oldest);
    }
  }

  // CORS + bounded timeout + per-IP rate limiting
  app.use((req, res, next) => {
    const origin = process.env.CORS_ORIGIN || "*";
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Idempotency-Key, Payment-Signature, X-Payment",
    );
    res.setHeader("Access-Control-Expose-Headers", "Payment-Required, Payment-Response, Idempotent-Replay");
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const bucket = rateBuckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(ip, { count: 1, resetAt: now + rateWindowMs });
    } else {
      bucket.count += 1;
      if (bucket.count > rateMax) {
        res.status(429).json({ error: "rate_limit_exceeded" });
        return;
      }
    }
    if (rateBuckets.size > 2000) {
      for (const [k, b] of rateBuckets.entries()) {
        if (b.resetAt <= now) rateBuckets.delete(k);
      }
    }

    res.setTimeout(requestTimeoutMs, () => {
      if (!res.headersSent) {
        res.status(504).json({ error: "request_timeout" });
      }
    });
    next();
  });

  app.get("/issuers", (_req, res) => {
    res.json({ active: issuerAddresses[0], issuers: issuerAddresses });
  });

  app.get("/health", (_req, res) => {
    const rev = store.getAgentRevenue("score");
    const payments = Object.values(store.read().payments).filter((p) => p.service === "score");
    res.json({
      ok: true,
      service: "score",
      network: `hedera:${config.network}`,
      active: issuerAddresses[0],
      sales: payments.length,
      revenueTinybar: rev.totalTinybars.toString(),
      externalRevenueTinybar: rev.externalTinybars.toString(),
      internalRevenueTinybar: rev.internalTinybars.toString(),
    });
  });

  app.get("/ready", async (_req, res) => {
    try {
      if (deps.checkReadyFn) {
        const check = await deps.checkReadyFn();
        if (!check.ok) {
          res.status(503).json({ ready: false, error: check.detail ?? "not ready" });
          return;
        }
        res.json({ ready: true, service: "score", network: `hedera:${config.network}` });
        return;
      }
      const addr = poolAddress();
      const [chainId, code] = await withRetry(() =>
        Promise.all([publicClient.getChainId(), publicClient.getCode({ address: addr })]),
      );
      if (chainId !== 296 || !code || code === "0x") {
        res.status(503).json({ ready: false, error: `Pool ${addr} unavailable on chain ${chainId}` });
        return;
      }
      res.json({ ready: true, service: "score", chainId, pool: addr });
    } catch (err) {
      res.status(503).json({ ready: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/stats", (_req, res) => {
    const rev = store.getAgentRevenue("score");
    const payments = Object.values(store.read().payments).filter((p) => p.service === "score");
    res.json({
      agent: "score",
      revenueTinybar: rev.totalTinybars.toString(),
      externalVerifiedRevenueTinybar: rev.externalVerifiedTinybars.toString(),
      externalUnverifiedRevenueTinybar: rev.externalUnverifiedTinybars.toString(),
      externalRevenueTinybar: rev.externalTinybars.toString(),
      internalRevenueTinybar: rev.internalTinybars.toString(),
      sales: payments.length,
    });
  });

  // Read-only AI decisions & treasury intelligence endpoints (no secret values exposed)
  app.get("/decisions", (req, res) => {
    const agent = typeof req.query.agent === "string" && req.query.agent ? req.query.agent : undefined;
    const decisions = store.getDecisions(agent).slice(-50).reverse();
    const aiCfg = loadAiProviderConfig();
    res.json({
      configuredProvider: aiCfg.provider,
      configuredModel: aiCfg.model ?? null,
      providerChain: loadAiProviderChain().map((p) => ({ provider: p.provider, model: p.model ?? null })),
      count: decisions.length,
      decisions,
    });
  });

  app.get("/treasury", (_req, res) => {
    const snap = store.read();
    const summary = summarizeLedger(snap.ledgerOutbox);
    res.json({
      revenueByAgent: snap.revenueByAgent,
      expensesByAgent: snap.expensesByAgent,
      contributionsByAgent: snap.contributionsByAgent,
      allocations: Object.values(snap.allocatedPayments).slice(-25),
      pendingSettlements: store.getPendingSettlements().length,
      pendingOps: Object.keys(snap.pendingOps).length,
      ledgerSummary: {
        verifiedExternalRevenueTinybars: summary.verifiedExternalRevenueTinybars.toString(),
        unverifiedExternalRevenueTinybars: summary.unverifiedExternalRevenueTinybars.toString(),
        internalRevenueTinybars: summary.internalRevenueTinybars.toString(),
        operatingExpensesTinybars: summary.operatingExpensesTinybars.toString(),
        financingFeesTinybars: summary.financingFeesTinybars.toString(),
        netOperatingProfitTinybars: summary.netOperatingProfitTinybars.toString(),
        verifiedNetOperatingProfitTinybars: summary.verifiedNetOperatingProfitTinybars.toString(),
      },
    });
  });

  const paywall =
    deps.paymentMiddleware ??
    (await makePaymentMiddleware({
      service: "score",
      payTo: deps.accountId,
      accountId: deps.accountId,
      privateKey: deps.privateKey,
      path: "/score",
      description: "Signed credit score for an AI agent",
      store,
    }));

  app.use(paywall);

  app.get("/score", async (req, res) => {
    const rawAddress = String(req.query.address || "");
    if (!/^0x[0-9a-fA-F]{40}$/.test(rawAddress)) {
      res.status(400).json({ error: "invalid_address", message: "address query param (0x40-hex) required" });
      return;
    }
    const normalizedAddress = rawAddress.toLowerCase() as `0x${string}`;

    const paymentHeader = req.header("payment-signature") || req.header("x-payment") || "";
    const authDigest = paymentHeader
      ? createHash("sha256").update(paymentHeader).digest("hex").slice(0, 16)
      : "none";
    const idempotencyKey = req.header("idempotency-key");
    const now = Date.now();
    pruneCache(now);

    const compositeKey = idempotencyKey
      ? `hedera:${config.network}:GET:/score:${normalizedAddress}:${authDigest}:${idempotencyKey}`
      : null;

    if (compositeKey) {
      const hit = cache.get(compositeKey);
      if (hit && hit.expires > now) {
        res.setHeader("Idempotent-Replay", "true");
        res.json(hit.body);
        return;
      }
    }

    try {
      const report = await compute(normalizedAddress);
      const { issuer, signature } = await sign(report, activeKey);
      const supplementaryEvidence = deps.buildIntelligenceFn
        ? await deps.buildIntelligenceFn(report)
        : await buildSupplementaryIntelligence(report, { store });
      const body = {
        ...report,
        issuer,
        signature,
        domain: "CommonScore/1",
        signedPayload: {
          agent: report.agent,
          score: report.score,
          limit: report.limit,
          feeBps: report.feeBps,
          updatedAt: report.updatedAt,
        },
        attestationScope: {
          signatureFormat: "EIP-712 CommonScore/1",
          signedFields: ["agent", "score", "limit", "feeBps", "updatedAt"],
          unsignedFields: ["supplementaryEvidence", "validUntil", "dataFreshnessSec"],
        },
        supplementaryEvidence,
      };
      if (compositeKey) {
        cache.set(compositeKey, { body, expires: now + ttlMs });
        pruneCache(now);
      }
      res.json(body);
    } catch (err) {
      res.status(500).json({ error: "score_computation_failed", message: err instanceof Error ? err.message : String(err) });
    }
  });

  return app;
}

export async function startScoreServer() {
  validateServiceEnv("score");
  const agent = loadScoreAgent();
  const signers = loadScoreSigners();
  await reconcilePendingSettlements({
    serviceFilter: "score",
    accountId: agent.accountId,
    privateKey: agent.privateKey,
  }).catch((err) => {
    console.warn("score settlement recovery skipped:", err instanceof Error ? err.message : String(err));
  });
  const app = await createScoreApp({
    issuerKeys: signers,
    accountId: agent.accountId,
    privateKey: agent.privateKey,
  });

  const server = app.listen(agent.port, "0.0.0.0", () => {
    console.log(`score listening on http://0.0.0.0:${agent.port}/score`);
  });

  const shutdown = (signal: string) => {
    console.log(`received ${signal}, shutting down score service`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  startScoreServer().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
