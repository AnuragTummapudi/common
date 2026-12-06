import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { config, loadOwner, validateServiceEnv } from "./lib/config.js";
import { hashscanTopic } from "./lib/hedera.js";
import { flushLedgerOutbox } from "./lib/ledger.js";
import { defaultStore } from "./lib/store.js";

export async function runLedgerFlush() {
  validateServiceEnv("topic");
  if (!config.hcsTopicId || config.hcsTopicId.includes("xxxxx")) {
    throw new Error("HCS_TOPIC_ID is not configured. Run `npm --workspace services run topic` first.");
  }

  const owner = loadOwner();
  const store = defaultStore;
  const allBefore = store.read().ledgerOutbox;
  const pendingBefore = store.getPendingLedgerOutbox();

  console.log("=== Common 2.0 HCS Outbox Flush ===");
  console.log(`topicId: ${config.hcsTopicId} (${hashscanTopic(config.hcsTopicId)})`);
  console.log(`totalOutbox: ${allBefore.length} | pendingBefore: ${pendingBefore.length}`);

  if (pendingBefore.length === 0) {
    console.log("All outbox entries are already marked published.");
    return { flushed: 0, verifiedOnMirror: 0, total: allBefore.length };
  }

  const flushed = await flushLedgerOutbox(owner.accountId, owner.privateKey, undefined, { store });
  const pendingAfter = store.getPendingLedgerOutbox();
  console.log(`flushedThisRun: ${flushed} | pendingAfter: ${pendingAfter.length}`);

  if (pendingAfter.length > 0) {
    const firstErr = pendingAfter[0]?.hcsError ?? "unknown error";
    console.warn(`Some entries remain unpublished (${pendingAfter.length}): ${firstErr}`);
    if (firstErr.includes("50211") || firstErr.includes("DEADLINE_EXCEEDED") || firstErr.includes("400")) {
      console.warn("gRPC 50211/50212 is blocked in this proxy environment. Re-run `npm --workspace services run ledger:flush` from your unproxied host terminal.");
    }
  }

  // Confirm retrieved records via Mirror Node
  const mirrorRes = await fetch(`${config.mirrorUrl}/api/v1/topics/${config.hcsTopicId}/messages?limit=50&order=desc`, {
    signal: AbortSignal.timeout(5000),
  });
  const mirrorJson = mirrorRes.ok
    ? ((await mirrorRes.json()) as { messages?: Array<{ message: string; sequence_number: number; consensus_timestamp: string }> })
    : { messages: [] };

  const publishedIds = new Set(store.read().ledgerOutbox.map((e) => e.eventId));
  let verifiedOnMirror = 0;
  for (const m of mirrorJson.messages ?? []) {
    try {
      const decoded = JSON.parse(Buffer.from(m.message, "base64").toString("utf8")) as { eventId?: string; classification?: string };
      if (decoded.eventId && publishedIds.has(decoded.eventId)) {
        verifiedOnMirror += 1;
        console.log(`Mirror seq=${m.sequence_number} ts=${m.consensus_timestamp} eventId=${decoded.eventId} (${decoded.classification ?? "audit"})`);
      }
    } catch {
      // ignore non-json
    }
  }

  return { flushed, verifiedOnMirror, total: allBefore.length, pendingRemaining: pendingAfter.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runLedgerFlush()
    .then((r) => {
      if (r.pendingRemaining && r.pendingRemaining > 0) process.exitCode = 1;
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
