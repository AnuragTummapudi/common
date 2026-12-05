import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { loadAgents } from "./lib/config.js";
import { requestAdvance } from "./lib/pool.js";
import { hashscanTx } from "./lib/hedera.js";

const STORE = "data/relayed.json";

function loadStore(): Record<string, string> {
  if (!existsSync(STORE)) return {};
  try {
    return JSON.parse(readFileSync(STORE, "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
}

function saveStore(store: Record<string, string>): void {
  mkdirSync(dirname(STORE), { recursive: true });
  writeFileSync(STORE, JSON.stringify(store, null, 2));
}

async function main() {
  const [requestId, amountRaw, agentName, notBeforeRaw] = process.argv.slice(2);
  if (!requestId || !amountRaw || !agentName) {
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
    console.log(`[relay] request ${requestId} already relayed: ${store[requestId]}`);
    return;
  }

  const agent = loadAgents().find((a) => a.name === agentName);
  if (!agent) throw new Error(`unknown agent ${agentName}`);

  const hash = await requestAdvance(agent.privateKey, BigInt(amountRaw), 3600);
  store[requestId] = hash;
  saveStore(store);
  console.log(`[relay] ${requestId} → ${agentName} ${amountRaw} tinybar tx=${hashscanTx(hash)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
