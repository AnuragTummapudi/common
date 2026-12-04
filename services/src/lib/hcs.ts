import { Client, AccountId, PrivateKey, TopicCreateTransaction, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { config } from "./config.js";

function clientFor(accountId: string, privateKey: string) {
  return Client.forTestnet().setOperator(
    AccountId.fromString(accountId),
    PrivateKey.fromStringECDSA(privateKey),
  );
}

export async function createTopic(accountId: string, privateKey: string): Promise<string> {
  const client = clientFor(accountId, privateKey);
  try {
    const tx = await new TopicCreateTransaction().setTopicMemo("common-pool").execute(client);
    const receipt = await tx.getReceipt(client);
    return receipt.topicId!.toString();
  } finally {
    client.close();
  }
}

export async function submitAudit(
  accountId: string,
  privateKey: string,
  payload: Record<string, unknown>,
): Promise<string> {
  if (!config.hcsTopicId) return "";
  const client = clientFor(accountId, privateKey);
  try {
    const tx = await new TopicMessageSubmitTransaction({
      topicId: config.hcsTopicId,
      message: JSON.stringify({ ...payload, ts: Date.now() }),
    }).execute(client);
    const receipt = await tx.getReceipt(client);
    return receipt.status.toString();
  } finally {
    client.close();
  }
}
