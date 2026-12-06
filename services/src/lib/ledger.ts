import { submitAudit, type HcsSubmissionResult } from "./hcs.js";
import { DurableStore, defaultStore, type LedgerClassification, type LedgerOutboxEntry } from "./store.js";
import { config } from "./config.js";

export type { LedgerClassification, LedgerOutboxEntry };

export interface LedgerRecordInput {
  eventId: string;
  relatedOperationId?: string;
  classification: LedgerClassification;
  agent: string;
  amountTinybars: bigint;
  tx?: string;
  counterparty?: string;
  memo: string;
  details?: Record<string, string | number | boolean>;
  ts?: number;
}

export interface LedgerPublisher {
  publish: (
    accountId: string,
    privateKey: string,
    payload: Record<string, unknown>,
  ) => Promise<HcsSubmissionResult>;
}

const defaultPublisher: LedgerPublisher = {
  publish: (accountId, privateKey, payload) => submitAudit(accountId, privateKey, payload),
};

export interface LedgerSummary {
  externalRevenueTinybars: bigint;
  verifiedExternalRevenueTinybars: bigint;
  unverifiedExternalRevenueTinybars: bigint;
  internalRevenueTinybars: bigint;
  operatingExpensesTinybars: bigint;
  poolContributionsTinybars: bigint;
  capitalDepositsTinybars: bigint;
  loanPrincipalReceivedTinybars: bigint;
  principalRepaidTinybars: bigint;
  financingFeesTinybars: bigint;
  transactionFeesTinybars: bigint;
  auctionPayoutsTinybars: bigint;
  realizedLossesTinybars: bigint;
  netOperatingProfitTinybars: bigint; // total external revenue - expenses - fees
  verifiedNetOperatingProfitTinybars: bigint; // strictly verified external revenue - expenses - fees
  uniqueEventCount: number;
}

/**
 * Persist a confirmed financial or audit record to the durable outbox before attempting HCS
 * publication. Failed HCS writes never drop confirmed financial records and can be retried
 * via flushLedgerOutbox() without creating duplicate entries.
 */
export async function recordLedgerEvent(
  accountId: string | undefined,
  privateKey: string | undefined,
  input: LedgerRecordInput,
  deps: { store?: DurableStore; publisher?: LedgerPublisher } = {},
): Promise<LedgerOutboxEntry> {
  const store = deps.store ?? defaultStore;
  const publisher = deps.publisher ?? defaultPublisher;

  const entry: LedgerOutboxEntry = {
    schemaVersion: "2.0",
    eventId: input.eventId,
    relatedOperationId: input.relatedOperationId,
    agent: input.agent,
    network: `hedera:${config.network}`,
    asset: "HBAR",
    unit: input.classification === "audit_event" ? "none" : "tinybar",
    amountTinybars: input.amountTinybars.toString(),
    tx: input.tx,
    counterparty: input.counterparty,
    classification: input.classification,
    confirmationStatus: "confirmed",
    hcsStatus: "pending",
    hcsAttempts: 0,
    memo: input.memo,
    ts: input.ts ?? Date.now(),
    details: input.details,
  };

  const { inserted, entry: stored } = await store.enqueueLedgerEntry(entry);
  if (!inserted && stored.hcsStatus === "published") {
    return stored;
  }

  if (!accountId || !privateKey || !config.hcsTopicId) {
    return stored;
  }

  return publishOutboxEntry(accountId, privateKey, stored, store, publisher);
}

async function publishOutboxEntry(
  accountId: string,
  privateKey: string,
  entry: LedgerOutboxEntry,
  store: DurableStore,
  publisher: LedgerPublisher,
): Promise<LedgerOutboxEntry> {
  const attempts = entry.hcsAttempts + 1;
  try {
    const res = await publisher.publish(accountId, privateKey, {
      schemaVersion: entry.schemaVersion,
      eventId: entry.eventId,
      relatedOperationId: entry.relatedOperationId,
      type: legacyTypeFor(entry.classification),
      classification: entry.classification,
      agent: entry.agent,
      network: entry.network,
      asset: entry.asset,
      unit: entry.unit,
      amount: entry.amountTinybars,
      tx: entry.tx,
      counterparty: entry.counterparty,
      confirmationStatus: entry.confirmationStatus,
      memo: entry.memo,
      ts: entry.ts,
      ...entry.details,
    });
    if (res.published) {
      await store.updateLedgerEntryStatus(entry.eventId, {
        hcsStatus: "published",
        hcsAttempts: attempts,
        hcsError: undefined,
        hcsReceiptStatus: res.status ?? "SUCCESS",
      });
      return { ...entry, hcsStatus: "published", hcsAttempts: attempts, hcsReceiptStatus: res.status ?? "SUCCESS" };
    }
    await store.updateLedgerEntryStatus(entry.eventId, {
      hcsStatus: "failed",
      hcsAttempts: attempts,
      hcsError: "HCS topic not configured or non-success receipt",
    });
    return { ...entry, hcsStatus: "failed", hcsAttempts: attempts };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await store.updateLedgerEntryStatus(entry.eventId, {
      hcsStatus: "failed",
      hcsAttempts: attempts,
      hcsError: message,
    });
    return { ...entry, hcsStatus: "failed", hcsAttempts: attempts, hcsError: message };
  }
}

/** Flush any pending/failed HCS outbox entries for an agent after restart or outage. */
export async function flushLedgerOutbox(
  accountId: string,
  privateKey: string,
  agentFilter?: string,
  deps: { store?: DurableStore; publisher?: LedgerPublisher } = {},
): Promise<number> {
  const store = deps.store ?? defaultStore;
  const publisher = deps.publisher ?? defaultPublisher;
  const pending = store.getPendingLedgerOutbox().filter((e) => !agentFilter || e.agent === agentFilter);
  let flushed = 0;
  for (const entry of pending) {
    const res = await publishOutboxEntry(accountId, privateKey, entry, store, publisher);
    if (res.hcsStatus === "published") flushed += 1;
  }
  return flushed;
}

/** Deduplicate entries by eventId and compute P&L without misclassifying debt/capital as revenue. */
export function summarizeLedger(entries: LedgerOutboxEntry[]): LedgerSummary {
  const seen = new Set<string>();
  const s: LedgerSummary = {
    externalRevenueTinybars: 0n,
    verifiedExternalRevenueTinybars: 0n,
    unverifiedExternalRevenueTinybars: 0n,
    internalRevenueTinybars: 0n,
    operatingExpensesTinybars: 0n,
    poolContributionsTinybars: 0n,
    capitalDepositsTinybars: 0n,
    loanPrincipalReceivedTinybars: 0n,
    principalRepaidTinybars: 0n,
    financingFeesTinybars: 0n,
    transactionFeesTinybars: 0n,
    auctionPayoutsTinybars: 0n,
    realizedLossesTinybars: 0n,
    netOperatingProfitTinybars: 0n,
    verifiedNetOperatingProfitTinybars: 0n,
    uniqueEventCount: 0,
  };

  for (const entry of entries) {
    if (seen.has(entry.eventId)) continue;
    seen.add(entry.eventId);
    s.uniqueEventCount += 1;
    const amt = BigInt(entry.amountTinybars);
    switch (entry.classification) {
      case "external_verified":
        s.verifiedExternalRevenueTinybars += amt;
        s.externalRevenueTinybars += amt;
        break;
      case "external_unverified":
      case "external_revenue":
        s.unverifiedExternalRevenueTinybars += amt;
        s.externalRevenueTinybars += amt;
        break;
      case "internal_revenue":
        s.internalRevenueTinybars += amt;
        break;
      case "operating_expense":
        s.operatingExpensesTinybars += amt;
        break;
      case "pool_contribution":
        s.poolContributionsTinybars += amt;
        break;
      case "capital_deposit":
        s.capitalDepositsTinybars += amt;
        break;
      case "loan_principal_received":
        s.loanPrincipalReceivedTinybars += amt;
        break;
      case "principal_repayment":
        s.principalRepaidTinybars += amt;
        break;
      case "financing_fee":
        s.financingFeesTinybars += amt;
        break;
      case "transaction_fee":
        s.transactionFeesTinybars += amt;
        break;
      case "auction_payout":
        s.auctionPayoutsTinybars += amt;
        break;
      case "realized_credit_loss":
        s.realizedLossesTinybars += amt;
        break;
      case "audit_event":
        break;
    }
  }

  s.netOperatingProfitTinybars =
    s.externalRevenueTinybars - s.operatingExpensesTinybars - s.financingFeesTinybars - s.transactionFeesTinybars;
  s.verifiedNetOperatingProfitTinybars =
    s.verifiedExternalRevenueTinybars - s.operatingExpensesTinybars - s.financingFeesTinybars - s.transactionFeesTinybars;
  return s;
}

function legacyTypeFor(classification: LedgerClassification): string {
  switch (classification) {
    case "external_verified":
    case "external_unverified":
    case "external_revenue":
    case "internal_revenue":
      return "revenue";
    case "operating_expense":
    case "transaction_fee":
      return "cost";
    case "pool_contribution":
      return "contribution";
    case "loan_principal_received":
      return "advance";
    case "principal_repayment":
    case "financing_fee":
      return "repay";
    case "auction_payout":
      return "payout";
    default:
      return classification;
  }
}
