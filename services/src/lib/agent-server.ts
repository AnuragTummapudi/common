import express, { type Express } from "express";
import { loadAgent, type AgentName } from "./config.js";
import { makePaymentMiddleware } from "./x402.js";
import { defaultStore } from "./store.js";

export async function startAgentService(
  name: AgentName,
  payloadFactory: () => Record<string, unknown> | Promise<Record<string, unknown>>,
): Promise<Express> {
  const agent = loadAgent(name);
  const app = express();
  app.disable("x-powered-by");

  app.get("/stats", (_req, res) => {
    const rev = defaultStore.getAgentRevenue(agent.name);
    const calls = Object.values(defaultStore.read().payments).filter((p) => p.service === agent.name).length;
    res.json({
      agent: agent.name,
      revenueTinybar: rev.totalTinybars.toString(),
      externalRevenueTinybar: rev.externalTinybars.toString(),
      internalRevenueTinybar: rev.internalTinybars.toString(),
      calls,
    });
  });

  app.get("/health", (_req, res) => {
    const calls = Object.values(defaultStore.read().payments).filter((p) => p.service === agent.name).length;
    res.json({ ok: true, agent: agent.name, calls });
  });

  app.use(
    await makePaymentMiddleware({
      service: agent.name,
      payTo: agent.accountId,
      accountId: agent.accountId,
      privateKey: agent.privateKey,
      path: agent.path,
      description: agent.description,
    }),
  );

  app.get(agent.path, async (_req, res) => {
    const payload = await payloadFactory();
    res.json({ ...payload, source: agent.name, ts: Date.now() });
  });

  app.listen(agent.port, () => {
    console.log(`${agent.name} listening on http://localhost:${agent.port}${agent.path}`);
  });
  return app;
}
