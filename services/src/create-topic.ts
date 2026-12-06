import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { config, loadOwner, validateServiceEnv } from "./lib/config.js";
import { upsertEnvVars } from "./lib/env-file.js";
import { createTopic, submitAudit } from "./lib/hcs.js";

async function checkMirrorTopicExists(topicId: string): Promise<boolean> {
  if (!/^\d+\.\d+\.\d+$/.test(topicId)) return false;
  try {
    const res = await fetch(`${config.mirrorUrl}/api/v1/topics/${topicId}`, { signal: AbortSignal.timeout(4000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function main() {
  if (config.network !== "testnet") {
    throw new Error(`Topic creation is testnet-only; refusing network=${config.network}`);
  }
  validateServiceEnv("topic");
  const args = process.argv.slice(2);
  const forceNew = args.includes("--force") || process.env.TOPIC_FORCE_NEW === "1";
  const owner = loadOwner();

  let topicId = config.hcsTopicId;
  let reused = false;

  if (topicId && !forceNew && (await checkMirrorTopicExists(topicId))) {
    reused = true;
    console.log(`Reusing verified HCS topic: ${topicId} (pass --force to create a new topic)`);
  } else {
    topicId = await createTopic(owner.accountId, owner.privateKey);
    console.log("Created HCS topic:", topicId);
  }

  // Persist immediately so local config stays in sync
  upsertEnvVars({
    HCS_TOPIC_ID: topicId,
    VITE_HCS_TOPIC_ID: topicId,
  });

  // Submit verification audit event & verify Mirror Node retrieval
  const marker = `topic-verify-${Date.now()}`;
  const submitRes = await submitAudit(
    owner.accountId,
    owner.privateKey,
    {
      schemaVersion: "2.0",
      eventId: marker,
      classification: "audit_event",
      type: "audit_event",
      agent: "owner",
      memo: reused ? "HCS topic reuse check" : "HCS topic creation check",
      ts: Date.now(),
    },
    topicId,
  );
  console.log("HCS submit status:", submitRes.status, "tx:", submitRes.transactionId ?? "n/a");

  // Brief wait for Mirror Node indexing
  let foundOnMirror = false;
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const res = await fetch(`${config.mirrorUrl}/api/v1/topics/${topicId}/messages?limit=10&order=desc`);
    if (res.ok) {
      const json = (await res.json()) as { messages?: Array<{ message: string; sequence_number: number }> };
      for (const m of json.messages ?? []) {
        try {
          const decoded = JSON.parse(Buffer.from(m.message, "base64").toString("utf8")) as { eventId?: string };
          if (decoded.eventId === marker) {
            foundOnMirror = true;
            console.log(`Mirror Node confirmed message seq=${m.sequence_number} on topic ${topicId}`);
            break;
          }
        } catch {
          // ignore
        }
      }
      if (foundOnMirror) break;
    }
  }

  console.log(`HashScan topic: https://hashscan.io/testnet/topic/${topicId}`);
  if (!foundOnMirror) {
    console.log("Mirror Node indexing still catching up; topic ID is persisted in .env.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
