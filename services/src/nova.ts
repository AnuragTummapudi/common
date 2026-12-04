import express from "express";
import { loadAgent } from "./lib/config.js";
import { makePaymentMiddleware } from "./lib/x402.js";
import { config } from "./lib/config.js";

const agent = loadAgent("nova");
const app = express();
const price = BigInt(config.priceTinybar);

let revenueTinybar = 0n;
let calls = 0;

app.use(makePaymentMiddleware(agent.accountId, agent.path, agent.description));

app.get(agent.path, (_req, res) => {
  revenueTinybar += price;
  calls += 1;
  res.json({ risk: 0.21, band: "low", source: "nova", ts: Date.now() });
});

app.get("/stats", (_req, res) => {
  res.json({ agent: agent.name, revenueTinybar: revenueTinybar.toString(), calls });
});

app.listen(agent.port, () => {
  console.log(`nova listening on http://localhost:${agent.port}${agent.path}`);
});
