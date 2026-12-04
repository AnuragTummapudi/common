import { loadOwner } from "./lib/config.js";
import { createTopic } from "./lib/hcs.js";
import { hashscanTopic } from "./lib/hedera.js";

async function main() {
  const owner = loadOwner();
  const topicId = await createTopic(owner.accountId, owner.privateKey);
  console.log("HCS topic:", topicId);
  console.log("HashScan:", hashscanTopic(topicId));
  console.log("\nAdd this to .env:\nHCS_TOPIC_ID=" + topicId);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
