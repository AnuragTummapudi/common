import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RequestHandler } from "express";
import { privateKeyToAccount } from "viem/accounts";
import { DurableStore } from "../src/lib/store.js";
import { createScoreApp } from "../src/score.js";
import { validateServiceEnv } from "../src/lib/config.js";

const ISSUER_KEY = ("0x" + "55".repeat(32)) as `0x${string}`;
const ADDR_A = "0x1111111111111111111111111111111111111111" as const;
const ADDR_B = "0x2222222222222222222222222222222222222222" as const;

function makeTempStore() {
  const dir = mkdtempSync(join(tmpdir(), "common-score-"));
  const store = new DurableStore(join(dir, "state.json"));
  return { store, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test("standalone Score API env validation does not require Atlas/Echo/Nova", () => {
  const backup = { ...process.env };
  try {
    delete process.env.ATLAS_ACCOUNT_ID;
    delete process.env.ATLAS_PRIVATE_KEY;
    delete process.env.ECHO_ACCOUNT_ID;
    delete process.env.NOVA_ACCOUNT_ID;
    delete process.env.OWNER_ACCOUNT_ID;
    process.env.SCORE_ACCOUNT_ID = "0.0.4242";
    process.env.SCORE_PRIVATE_KEY = ISSUER_KEY;
    process.env.POOL_ADDRESS = ADDR_A;
    assert.doesNotThrow(() => validateServiceEnv("score"));
  } finally {
    process.env = backup;
  }
});

test("Score API enforces auth, invalid address 400, idempotency binding, and cache bounds", async () => {
  const { store, cleanup } = makeTempStore();
  let computeCalls = 0;

  // Simulated x402 middleware: rejects missing payment-signature with 402,
  // cancels settlement if downstream returns >= 400, and records revenue only on 2xx.
  const mockPaywall: RequestHandler = (req, res, next) => {
    const sig = req.header("payment-signature");
    if (!sig) {
      res.status(402).json({ error: "payment_required" });
      return;
    }
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode < 400 && !sig.startsWith("fail-settle")) {
        void store.recordConfirmedPayment({
          paymentId: `hedera:testnet:${sig}`,
          service: "score",
          network: "hedera:testnet",
          asset: "0.0.0",
          amountTinybars: "100000",
          payer: "0.0.9999",
          payTo: "0.0.4242",
          transaction: sig,
          classification: "external_revenue",
          status: "settled",
          settledAt: Date.now(),
        });
      }
      return origJson(body);
    }) as typeof res.json;
    next();
  };

  const app = await createScoreApp({
    issuerKeys: [ISSUER_KEY],
    accountId: "0.0.4242",
    privateKey: ISSUER_KEY,
    store,
    paymentMiddleware: mockPaywall,
    maxCacheEntries: 2,
    checkReadyFn: async () => ({ ok: true }),
    computeScoreFn: async (addr) => {
      computeCalls += 1;
      return {
        agent: addr,
        score: addr === ADDR_A ? 610 : 540,
        limit: addr === ADDR_A ? "1800000" : "900000",
        feeBps: addr === ADDR_A ? 895 : 930,
        contributed: "3100000",
        received: "0",
        repayments: 2,
        advances: 3,
        delinquent: false,
        updatedAt: 1_765_000_000 + computeCalls,
      };
    },
    signScoreFn: async (report) => ({
      issuer: privateKeyToAccount(ISSUER_KEY).address,
      signature: ("0x" + "aa".repeat(65)) as `0x${string}`,
    }),
  });

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;
    const issuers = (await (await fetch(`${base}/issuers`)).json()) as { active: string; issuers: string[] };
    assert.equal(issuers.active, privateKeyToAccount(ISSUER_KEY).address);

    const ready = await fetch(`${base}/ready`);
    assert.equal(ready.status, 200);

    // 1. Unauthenticated caller guessing Idempotency-Key gets 402
    const unauth = await fetch(`${base}/score?address=${ADDR_A}`, {
      headers: { "Idempotency-Key": "k1" },
    });
    assert.equal(unauth.status, 402);

    // 2. Invalid address returns 400 and does NOT charge/record revenue
    const invalid = await fetch(`${base}/score?address=bad`, {
      headers: { "Payment-Signature": "tx-invalid" },
    });
    assert.equal(invalid.status, 400);
    assert.equal(store.getAgentRevenue("score").totalTinybars, 0n);

    // 3. Valid paid request for ADDR_A with Idempotency-Key=k1
    const r1 = await fetch(`${base}/score?address=${ADDR_A}`, {
      headers: { "Payment-Signature": "tx-a1", "Idempotency-Key": "k1" },
    });
    assert.equal(r1.status, 200);
    const b1 = (await r1.json()) as { agent: string; score: number };
    assert.equal(b1.agent, ADDR_A);
    assert.equal(b1.score, 610);

    // 4. Reusing Idempotency-Key=k1 for DIFFERENT address ADDR_B must NOT return ADDR_A's report!
    const r2 = await fetch(`${base}/score?address=${ADDR_B}`, {
      headers: { "Payment-Signature": "tx-a1", "Idempotency-Key": "k1" },
    });
    assert.equal(r2.status, 200);
    assert.equal(r2.headers.get("idempotent-replay"), null);
    const b2 = (await r2.json()) as { agent: string; score: number };
    assert.equal(b2.agent, ADDR_B);
    assert.equal(b2.score, 540);

    // 5. Same address + same auth + same Idempotency-Key replays cached report and deduplicates tx-a1
    const r3 = await fetch(`${base}/score?address=${ADDR_A}`, {
      headers: { "Payment-Signature": "tx-a1", "Idempotency-Key": "k1" },
    });
    assert.equal(r3.status, 200);
    assert.equal(r3.headers.get("idempotent-replay"), "true");
    // Give microtask a tick for async store update
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(store.getAgentRevenue("score").externalTinybars, 100_000n);

    // 6. Failed settlement must NOT record revenue
    const rFail = await fetch(`${base}/score?address=${ADDR_A}`, {
      headers: { "Payment-Signature": "fail-settle-1" },
    });
    assert.equal(rFail.status, 200);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(store.getAgentRevenue("score").externalTinybars, 100_000n);

    // 7. Cache limit (maxCacheEntries = 2): adding a 3rd key evicts the 1st
    await fetch(`${base}/score?address=${ADDR_A}`, {
      headers: { "Payment-Signature": "tx-c3", "Idempotency-Key": "k3" },
    });
    const r1AfterEvict = await fetch(`${base}/score?address=${ADDR_A}`, {
      headers: { "Payment-Signature": "tx-a1", "Idempotency-Key": "k1" },
    });
    assert.equal(r1AfterEvict.headers.get("idempotent-replay"), null);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    cleanup();
  }
});
