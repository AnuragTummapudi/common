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

export interface HcsSubmissionResult {
  published: boolean;
  topicId: string;
  transactionId?: string;
  status?: string;
}

export async function submitAudit(
  accountId: string,
  privateKey: string,
  payload: Record<string, unknown>,
  topicOverride?: string,
): Promise<HcsSubmissionResult> {
  const topicId = topicOverride || config.hcsTopicId;
  if (!topicId) {
    return { published: false, topicId: "" };
  }
  const client = clientFor(accountId, privateKey);
  try {
    const tx = await new TopicMessageSubmitTransaction({
      topicId,
      message: JSON.stringify({ ...payload, ts: payload.ts ?? Date.now() }),
    }).execute(client);
    const receipt = await tx.getReceipt(client);
    return {
      published: receipt.status.toString() === "SUCCESS",
      topicId,
      transactionId: tx.transactionId.toString(),
      status: receipt.status.toString(),
    };
  } finally {
    client.close();
  }
}
