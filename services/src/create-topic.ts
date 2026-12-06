import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { config, loadOwner, validateServiceEnv } from "./lib/config.js";
import { createTopic } from "./lib/hcs.js";
import { hashscanTopic } from "./lib/hedera.js";

async function main() {
  validateServiceEnv("topic");
  if (config.hcsTopicId && !config.hcsTopicId.includes("xxxxx")) {
    console.log("HCS_TOPIC_ID already configured:", config.hcsTopicId);
    console.log("HashScan:", hashscanTopic(config.hcsTopicId));
    return;
  }

  const owner = loadOwner();
  const topicId = await createTopic(owner.accountId, owner.privateKey);

  const outPath = resolve(process.cwd(), "data/deployments.json");
  mkdirSync(dirname(outPath), { recursive: true });
  let existing: Record<string, unknown> = {};
  if (existsSync(outPath)) {
    try {
      existing = JSON.parse(readFileSync(outPath, "utf8")) as Record<string, unknown>;
    } catch {
      existing = {};
    }
  }
  const tmp = `${outPath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...existing, hcsTopicId: topicId }, null, 2), "utf8");
  renameSync(tmp, outPath);

  console.log("HCS topic:", topicId);
  console.log("HashScan:", hashscanTopic(topicId));
  console.log("\nAdd this to .env:\nHCS_TOPIC_ID=" + topicId);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
