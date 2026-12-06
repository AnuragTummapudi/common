import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { loadAgents } from "./lib/config.js";
import { assertTxSucceeded, requestAdvance } from "./lib/pool.js";
import { hashscanTx } from "./lib/hedera.js";

const STORE = "data/relayed.json";

function loadStore(): Record<string, { txHash: string; agent: string; amountTinybars: string; relayedAt: string }> {
  if (!existsSync(STORE)) return {};
  try {
    return JSON.parse(readFileSync(STORE, "utf8")) as Record<
      string,
      { txHash: string; agent: string; amountTinybars: string; relayedAt: string }
    >;
  } catch {
    return {};
  }
}

function saveStoreAtomic(
  store: Record<string, { txHash: string; agent: string; amountTinybars: string; relayedAt: string }>,
): void {
  mkdirSync(dirname(STORE), { recursive: true });
  const tmp = `${STORE}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(store, null, 2));
  renameSync(tmp, STORE);
}

async function main() {
  const [requestId, amountRaw, agentName, notBeforeRaw] = process.argv.slice(2);
  if (!requestId || !amountRaw || !agentName || !/^\d+$/.test(amountRaw)) {
    console.error("usage: npm run relay -- <requestId> <amountTinybar> <agent> [notBeforeEpoch]");
    process.exit(1);
  }

  const notBefore = Number(notBeforeRaw || 0);
  if (notBefore > 0 && Math.floor(Date.now() / 1000) < notBefore) {
    console.log(`[relay] timelock not elapsed until ${notBefore}`);
    return;
  }

  const store = loadStore();
  if (store[requestId]) {
    console.log(`[relay] request ${requestId} already relayed: ${store[requestId].txHash}`);
    return;
  }

  const agent = loadAgents().find((a) => a.name === agentName);
  if (!agent) throw new Error(`unknown agent ${agentName}`);

  const amountTinybars = BigInt(amountRaw);
  const res = assertTxSucceeded(
    await requestAdvance(agent.privateKey, amountTinybars, 3600, `relay:${requestId}`, agent.name),
  );
  store[requestId] = {
    txHash: res.hash,
    agent: agentName,
    amountTinybars: amountTinybars.toString(),
    relayedAt: new Date().toISOString(),
  };
  saveStoreAtomic(store);
  console.log(`[relay] ${requestId} -> ${agentName} ${amountTinybars} tinybars tx=${hashscanTx(res.hash)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
