import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { config, loadKnownBuilderIdentities } from "./lib/config.js";
import { upsertEnvVars } from "./lib/env-file.js";
import { finalizeConfirmedSettlement } from "./lib/x402.js";

export interface ExternalVerificationResult {
  verified: boolean;
  payerAccountId: string;
  transactionId: string;
  amountTinybars?: string;
  reason?: string;
}

/**
 * Verify an independent participant's x402 HBAR payment using public Hedera Mirror Node data.
 * Never requests the external participant's private key.
 */
export async function verifyExternalTransaction(
  payerAccountId: string,
  transactionId: string,
  opts: {
    mirrorUrl?: string;
    recipientAccountId?: string;
    minAmountTinybars?: bigint;
    builderIdentities?: Set<string>;
    persistEnv?: boolean;
  } = {},
): Promise<ExternalVerificationResult> {
  if (!/^\d+\.\d+\.\d+$/.test(payerAccountId)) {
    return { verified: false, payerAccountId, transactionId, reason: "Invalid Hedera accountId format (expected 0.0.xxxxx)" };
  }
  const builderIds = opts.builderIdentities ?? loadKnownBuilderIdentities();
  if (builderIds.has(payerAccountId.toLowerCase())) {
    return {
      verified: false,
      payerAccountId,
      transactionId,
      reason: "Payer belongs to known builder identities; cannot be classified as external_verified.",
    };
  }

  const recipient = opts.recipientAccountId ?? process.env.SCORE_ACCOUNT_ID;
  if (!recipient || !/^\d+\.\d+\.\d+$/.test(recipient)) {
    return { verified: false, payerAccountId, transactionId, reason: "SCORE_ACCOUNT_ID is not configured locally." };
  }

  const mirror = opts.mirrorUrl ?? config.mirrorUrl;
  const normalizedTx = transactionId.replace("@", "-").replace(/\.(\d+)$/, "-$1");
  const res = await fetch(`${mirror}/api/v1/transactions/${encodeURIComponent(normalizedTx)}`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    return {
      verified: false,
      payerAccountId,
      transactionId,
      reason: `Mirror Node lookup HTTP ${res.status} for transaction ${normalizedTx}`,
    };
  }

  const data = (await res.json()) as {
    transactions?: Array<{
      result?: string;
      transfers?: Array<{ account: string; amount: number }>;
    }>;
  };
  const tx = data.transactions?.[0];
  if (!tx || tx.result !== "SUCCESS") {
    return {
      verified: false,
      payerAccountId,
      transactionId,
      reason: `Mirror Node tx result=${tx?.result ?? "not_found"} (expected SUCCESS)`,
    };
  }

  const paidFromPayer = (tx.transfers ?? [])
    .filter((t) => t.account === payerAccountId && t.amount < 0)
    .reduce((sum, t) => sum + BigInt(-t.amount), 0n);
  const receivedByScore = (tx.transfers ?? [])
    .filter((t) => t.account === recipient && t.amount > 0)
    .reduce((sum, t) => sum + BigInt(t.amount), 0n);

  const minAmt = opts.minAmountTinybars ?? BigInt(config.priceTinybar);
  if (paidFromPayer < minAmt || receivedByScore < minAmt) {
    return {
      verified: false,
      payerAccountId,
      transactionId,
      reason: `Transfer amounts insufficient (payerOut=${paidFromPayer}, scoreIn=${receivedByScore}, expected >=${minAmt})`,
    };
  }

  await finalizeConfirmedSettlement({
    paymentId: `hedera:${config.network}:${transactionId}`,
    service: "score",
    network: `hedera:${config.network}`,
    asset: "0.0.0",
    amountTinybars: receivedByScore.toString(),
    payer: payerAccountId,
    payTo: recipient,
    transaction: transactionId,
    classification: "external_verified",
    status: "settled",
    settledAt: Date.now(),
  });

  if (opts.persistEnv) {
    const existing = (process.env.VERIFIED_EXTERNAL_PAYERS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!existing.includes(payerAccountId)) {
      existing.push(payerAccountId);
      upsertEnvVars({ VERIFIED_EXTERNAL_PAYERS: existing.join(",") });
    }
  }

  return {
    verified: true,
    payerAccountId,
    transactionId,
    amountTinybars: receivedByScore.toString(),
  };
}

async function main() {
  const [payerAccountId, transactionId] = process.argv.slice(2);
  if (!payerAccountId || !transactionId) {
    console.error("Usage: npm --workspace services run verify:external -- <payerAccountId> <transactionId>");
    process.exit(1);
  }
  const res = await verifyExternalTransaction(payerAccountId, transactionId, { persistEnv: true });
  console.log(JSON.stringify(res, null, 2));
  if (!res.verified) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
