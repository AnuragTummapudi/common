import express from "express";
import { privateKeyToAccount } from "viem/accounts";
import { config, loadScoreAgent, loadScoreSigners } from "./lib/config.js";
import { makePaymentMiddleware } from "./lib/x402.js";
import { computeScore, signScore } from "./lib/score.js";
import { recordLedger } from "./lib/ledger.js";

async function main() {
  const agent = loadScoreAgent();
  const signers = loadScoreSigners();
  const activeKey = signers[0];
  const issuerAddresses = signers.map((key) => privateKeyToAccount(key).address);
  const app = express();
  const price = BigInt(config.priceTinybar);

  let revenueTinybar = 0n;
  let sales = 0;

  const cache = new Map<string, { body: Record<string, unknown>; expires: number }>();
  const TTL_MS = 5 * 60 * 1000;

  app.get("/issuers", (_req, res) => {
    res.json({ active: issuerAddresses[0], issuers: issuerAddresses });
  });

  app.get("/health", (_req, res) => {
    res.json({
      ok: true,
      agent: "score",
      active: issuerAddresses[0],
      sales,
      revenueTinybar: revenueTinybar.toString(),
    });
  });

  app.use(await makePaymentMiddleware(agent.accountId, "/score", "Signed credit score for an AI agent"));

  app.get("/score", async (req, res) => {
    const address = String(req.query.address || "");
    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
      res.status(400).json({ error: "address query param required" });
      return;
    }

    const key = req.header("idempotency-key");
    if (key) {
      const hit = cache.get(key);
      if (hit && hit.expires > Date.now()) {
        res.setHeader("Idempotent-Replay", "true");
        res.json(hit.body);
        return;
      }
    }

    try {
      const report = await computeScore(address as `0x${string}`);
      const { issuer, signature } = await signScore(report, activeKey);
      revenueTinybar += price;
      sales += 1;
      await recordLedger(agent.accountId, agent.privateKey, {
        kind: "revenue",
        agent: "score",
        amountTinybar: price,
        memo: `score:${address}`,
      });
      const body = { ...report, issuer, signature, domain: "CommonScore/1" };
      if (key) cache.set(key, { body, expires: Date.now() + TTL_MS });
      res.json(body);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/stats", (_req, res) => {
    res.json({ agent: "score", revenueTinybar: revenueTinybar.toString(), sales });
  });

  app.listen(agent.port, () => {
    console.log(`score listening on http://localhost:${agent.port}/score`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
