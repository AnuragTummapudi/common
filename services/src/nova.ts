import express from "express";
import { loadAgent, config } from "./lib/config.js";
import { makePaymentMiddleware } from "./lib/x402.js";

async function main() {
  const agent = loadAgent("nova");
  const app = express();
  const price = BigInt(config.priceTinybar);

  let revenueTinybar = 0n;
  let calls = 0;

  app.use(await makePaymentMiddleware(agent.accountId, agent.path, agent.description));

  app.get(agent.path, (_req, res) => {
    revenueTinybar += price;
    calls += 1;
    res.json({ risk: 0.21, band: "low", source: "nova", ts: Date.now() });
  });

  app.get("/stats", (_req, res) => {
    res.json({ agent: agent.name, revenueTinybar: revenueTinybar.toString(), calls });
  });

  app.get("/health", (_req, res) => {
    res.json({ ok: true, agent: agent.name, calls });
  });

  app.listen(agent.port, () => {
    console.log(`nova listening on http://localhost:${agent.port}${agent.path}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
