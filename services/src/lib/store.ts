import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export type RevenueClassification =
  | "external_verified"
  | "external_unverified"
  | "internal_revenue"
  | "external_revenue"; // legacy alias -> counted as external_unverified (conservative)

export interface PaymentRecord {
  paymentId: string; // canonical key: `${network}:${transaction}`
  service: string;
  network: string;
  asset: string;
  amountTinybars: string;
  payer: string;
  payTo: string;
  transaction: string;
  classification: RevenueClassification;
  status: "settled";
  settledAt: number;
}

export type TxLifecycleStatus =
  | "prepared"
  | "submitted"
  | "confirmed"
  | "reverted"
  | "pending"
  | "unknown"
  | "reconciled";

export interface PendingTxOp {
  opId: string;
  agent?: string;
  kind: string;
  chainId: number;
  contract: `0x${string}`;
  sender: `0x${string}`;
  functionName: string;
  valueWeibars: string;
  nonce?: number;
  hash?: `0x${string}`;
  signedTxHash?: `0x${string}`;
  preBroadcast?: boolean;
  status: TxLifecycleStatus;
  blockNumber?: string;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PersistedAuctionSalt {
  agent: string;
  auctionId: string;
  round: string;
  discountBps: number;
  salt: `0x${string}`;
  commitment: `0x${string}`;
  commitOpId?: string;
  revealOpId?: string;
  status: "prepared" | "committed" | "revealed";
  updatedAt: number;
}

export type LedgerClassification =
  | "external_verified"
  | "external_unverified"
  | "external_revenue"
  | "internal_revenue"
  | "operating_expense"
  | "capital_deposit"
  | "pool_contribution"
  | "loan_principal_received"
  | "principal_repayment"
  | "financing_fee"
  | "transaction_fee"
  | "auction_payout"
  | "realized_credit_loss"
  | "audit_event";

export interface LedgerOutboxEntry {
  schemaVersion: "2.0";
  eventId: string;
  relatedOperationId?: string;
  agent: string;
  network: string;
  asset: string;
  unit: "tinybar" | "none";
  amountTinybars: string;
  tx?: string;
  counterparty?: string;
  classification: LedgerClassification;
  confirmationStatus: "confirmed";
  hcsStatus: "pending" | "published" | "failed";
  hcsAttempts: number;
  hcsError?: string;
  hcsReceiptStatus?: string;
  memo: string;
  ts: number;
  details?: Record<string, string | number | boolean>;
}

export interface PendingSettlementRecord {
  paymentId: string;
  service: string;
  network: string;
  amountTinybars: string;
  payer: string;
  payTo: string;
  transaction: string;
  classification: RevenueClassification;
  status: "pending_reconciliation" | "reconciled" | "failed";
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export interface RevenueAllocationRecord {
  allocationId: string;
  agent: string;
  paymentId: string;
  confirmedPaymentTinybars: string;
  repaidTinybars: string;
  contributedTinybars: string;
  retainedTinybars: string;
  unpaidContributionCarriedTinybars: string;
  repayTx?: string;
  contributeTx?: string;
  status: "completed" | "partial" | "skipped";
  createdAt: number;
}

export interface PersistedDecisionRecord {
  decisionId: string;
  agent: string;
  strategy: string;
  decisionSource: "ai_model" | "deterministic_fallback" | "human_manual";
  provider?: string;
  model?: string;
  latencyMs?: number;
  fallbackReason?: string;
  opportunityId?: string;
  auctionId?: string;
  proposedAction: string;
  finalAction: string;
  amountTinybars: string;
  policyApproved: boolean;
  rejectionReasons: string[];
  justification: string;
  expectedBenefitTinybars: string;
  riskClassification: string;
  executionStatus: "proposed" | "rejected" | "executed" | "failed" | "held";
  txHash?: string;
  ledgerEventIds: string[];
  timestamp: number;
}

export interface AgentRevenueCounters {
  externalVerifiedTinybars?: string;
  externalUnverifiedTinybars?: string;
  externalTinybars: string;
  internalTinybars: string;
}

export interface AgentStateSnapshot {
  payments: Record<string, PaymentRecord>;
  pendingSettlements: Record<string, PendingSettlementRecord>;
  revenueByAgent: Record<string, AgentRevenueCounters>;
  expensesByAgent: Record<string, string>;
  contributionsByAgent: Record<string, { confirmedTinybars: string }>;
  allocatedPayments: Record<string, RevenueAllocationRecord>;
  pendingOps: Record<string, PendingTxOp>;
  auctionSalts: Record<string, PersistedAuctionSalt>;
  ledgerOutbox: LedgerOutboxEntry[];
  processedLedgerIds: Record<string, boolean>;
  decisions: PersistedDecisionRecord[];
}

function emptyState(): AgentStateSnapshot {
  return {
    payments: {},
    pendingSettlements: {},
    revenueByAgent: {},
    expensesByAgent: {},
    contributionsByAgent: {},
    allocatedPayments: {},
    pendingOps: {},
    auctionSalts: {},
    ledgerOutbox: [],
    processedLedgerIds: {},
    decisions: [],
  };
}

export function resolveStateFile(customPath?: string): string {
  return customPath || process.env.COMMON_STATE_FILE || resolve(process.cwd(), "data/state.json");
}

const locks = new Map<string, Promise<unknown>>();

function isProcessAlive(pid: number): boolean {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function acquireProcessFileLock(filePath: string, timeoutMs = 10_000): Promise<() => void> {
  mkdirSync(dirname(filePath), { recursive: true });
  const lockPath = `${filePath}.lock`;
  const start = Date.now();

  for (;;) {
    try {
      const fd = openSync(lockPath, "wx");
      writeFileSync(fd, JSON.stringify({ pid: process.pid, ts: Date.now() }), "utf8");
      closeSync(fd);
      return () => {
        try {
          unlinkSync(lockPath);
        } catch {
          // ignore if already removed
        }
      };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== "EEXIST") throw err;

      // Check for stale cross-process lock held by dead PID or exceeding age threshold
      try {
        const raw = readFileSync(lockPath, "utf8");
        const parsed = JSON.parse(raw) as { pid?: number; ts?: number };
        const age = Date.now() - (parsed.ts ?? statSync(lockPath).mtimeMs);
        if ((parsed.pid && !isProcessAlive(parsed.pid)) || age > 30_000) {
          unlinkSync(lockPath);
          continue;
        }
      } catch {
        // retry loop
      }

      if (Date.now() - start > timeoutMs) {
        throw new Error(`Timed out acquiring inter-process state lock for ${filePath}`);
      }
      await new Promise((r) => setTimeout(r, 15));
    }
  }
}

async function withFileLock<T>(filePath: string, fn: () => Promise<T> | T): Promise<T> {
  const prev = locks.get(filePath) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((r) => {
    release = r;
  });
  const chained = prev.then(() => current);
  locks.set(filePath, chained);
  await prev;
  let releaseProcessLock: (() => void) | undefined;
  try {
    releaseProcessLock = await acquireProcessFileLock(filePath);
    return await fn();
  } finally {
    releaseProcessLock?.();
    release();
    if (locks.get(filePath) === chained) {
      locks.delete(filePath);
    }
  }
}

function readSnapshot(filePath: string): AgentStateSnapshot {
  if (!existsSync(filePath)) return emptyState();
  const raw = readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw) as Partial<AgentStateSnapshot>;
  return {
    payments: parsed.payments ?? {},
    pendingSettlements: parsed.pendingSettlements ?? {},
    revenueByAgent: parsed.revenueByAgent ?? {},
    expensesByAgent: parsed.expensesByAgent ?? {},
    contributionsByAgent: parsed.contributionsByAgent ?? {},
    allocatedPayments: parsed.allocatedPayments ?? {},
    pendingOps: parsed.pendingOps ?? {},
    auctionSalts: parsed.auctionSalts ?? {},
    ledgerOutbox: parsed.ledgerOutbox ?? [],
    processedLedgerIds: parsed.processedLedgerIds ?? {},
    decisions: parsed.decisions ?? [],
  };
}

function writeSnapshotAtomic(filePath: string, state: AgentStateSnapshot): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
  renameSync(tmp, filePath);
}

/**
 * Durable atomic JSON store for agent payments, pending chain operations,
 * auction salts, and HCS outbox. Never persists private keys.
 *
 * Container durability note: in ephemeral container environments (Railway/Fly/Render),
 * mount a persistent volume at the directory of `COMMON_STATE_FILE` so state survives
 * container replacement.
 */
export class DurableStore {
  readonly filePath: string;

  constructor(filePath?: string) {
    this.filePath = resolveStateFile(filePath);
  }

  read(): AgentStateSnapshot {
    return readSnapshot(this.filePath);
  }

  async mutate<T>(fn: (state: AgentStateSnapshot) => T | Promise<T>): Promise<T> {
    return withFileLock(this.filePath, async () => {
      const state = readSnapshot(this.filePath);
      const result = await fn(state);
      writeSnapshotAtomic(this.filePath, state);
      return result;
    });
  }

  async recordConfirmedPayment(record: PaymentRecord): Promise<{ recorded: boolean; record: PaymentRecord }> {
    return this.mutate((state) => {
      const existing = state.payments[record.paymentId];
      if (existing) {
        return { recorded: false, record: existing };
      }
      state.payments[record.paymentId] = record;
      const rev = state.revenueByAgent[record.service] ?? {
        externalVerifiedTinybars: "0",
        externalUnverifiedTinybars: "0",
        externalTinybars: "0",
        internalTinybars: "0",
      };
      const amt = BigInt(record.amountTinybars);
      if (record.classification === "external_verified") {
        rev.externalVerifiedTinybars = (BigInt(rev.externalVerifiedTinybars ?? "0") + amt).toString();
        rev.externalTinybars = (BigInt(rev.externalTinybars) + amt).toString();
      } else if (record.classification === "external_unverified" || record.classification === "external_revenue") {
        rev.externalUnverifiedTinybars = (BigInt(rev.externalUnverifiedTinybars ?? "0") + amt).toString();
        rev.externalTinybars = (BigInt(rev.externalTinybars) + amt).toString();
      } else {
        rev.internalTinybars = (BigInt(rev.internalTinybars) + amt).toString();
      }
      state.revenueByAgent[record.service] = rev;
      return { recorded: true, record };
    });
  }

  async recordConfirmedExpense(agent: string, amountTinybars: bigint): Promise<void> {
    await this.mutate((state) => {
      const current = BigInt(state.expensesByAgent[agent] ?? "0");
      state.expensesByAgent[agent] = (current + amountTinybars).toString();
    });
  }

  getAgentExpenses(agent: string): bigint {
    return BigInt(this.read().expensesByAgent[agent] ?? "0");
  }

  getAgentRevenue(agent: string): {
    externalVerifiedTinybars: bigint;
    externalUnverifiedTinybars: bigint;
    externalTinybars: bigint;
    internalTinybars: bigint;
    totalTinybars: bigint;
  } {
    const rev = this.read().revenueByAgent[agent];
    const externalTinybars = BigInt(rev?.externalTinybars ?? "0");
    const externalVerifiedTinybars = BigInt(rev?.externalVerifiedTinybars ?? "0");
    const externalUnverifiedTinybars =
      rev?.externalUnverifiedTinybars !== undefined
        ? BigInt(rev.externalUnverifiedTinybars)
        : externalTinybars - externalVerifiedTinybars;
    const internalTinybars = BigInt(rev?.internalTinybars ?? "0");
    return {
      externalVerifiedTinybars,
      externalUnverifiedTinybars,
      externalTinybars,
      internalTinybars,
      totalTinybars: externalTinybars + internalTinybars,
    };
  }

  async recordPendingSettlement(entry: PendingSettlementRecord): Promise<void> {
    await this.mutate((state) => {
      const existing = state.pendingSettlements[entry.paymentId];
      if (existing && existing.status === "reconciled") return;
      state.pendingSettlements[entry.paymentId] = entry;
    });
  }

  async markSettlementReconciled(paymentId: string): Promise<void> {
    await this.mutate((state) => {
      const existing = state.pendingSettlements[paymentId];
      if (existing) {
        state.pendingSettlements[paymentId] = { ...existing, status: "reconciled", error: undefined, updatedAt: Date.now() };
      }
    });
  }

  getPendingSettlements(): PendingSettlementRecord[] {
    return Object.values(this.read().pendingSettlements).filter((s) => s.status !== "reconciled");
  }

  getAllocation(paymentId: string): RevenueAllocationRecord | undefined {
    return this.read().allocatedPayments[paymentId];
  }

  async recordAllocation(record: RevenueAllocationRecord): Promise<{ recorded: boolean; record: RevenueAllocationRecord }> {
    return this.mutate((state) => {
      const existing = state.allocatedPayments[record.paymentId];
      if (existing) return { recorded: false, record: existing };
      state.allocatedPayments[record.paymentId] = record;
      return { recorded: true, record };
    });
  }

  async recordDecision(decision: PersistedDecisionRecord): Promise<void> {
    await this.mutate((state) => {
      const idx = state.decisions.findIndex((d) => d.decisionId === decision.decisionId);
      if (idx >= 0) {
        state.decisions[idx] = decision;
      } else {
        state.decisions.push(decision);
        if (state.decisions.length > 500) {
          state.decisions.splice(0, state.decisions.length - 500);
        }
      }
    });
  }

  getDecisions(agent?: string): PersistedDecisionRecord[] {
    const all = this.read().decisions;
    return agent ? all.filter((d) => d.agent === agent) : all;
  }

  getConfirmedContribution(agent: string): bigint {
    const entry = this.read().contributionsByAgent[agent];
    return BigInt(entry?.confirmedTinybars ?? "0");
  }

  async addConfirmedContribution(agent: string, amountTinybars: bigint): Promise<bigint> {
    return this.mutate((state) => {
      const current = BigInt(state.contributionsByAgent[agent]?.confirmedTinybars ?? "0");
      const next = current + amountTinybars;
      state.contributionsByAgent[agent] = { confirmedTinybars: next.toString() };
      return next;
    });
  }

  getPendingOp(opId: string): PendingTxOp | undefined {
    return this.read().pendingOps[opId];
  }

  async upsertPendingOp(op: PendingTxOp): Promise<void> {
    await this.mutate((state) => {
      state.pendingOps[op.opId] = op;
    });
  }

  getAuctionSalt(agent: string, auctionId: bigint | string): PersistedAuctionSalt | undefined {
    return this.read().auctionSalts[`${agent}:${auctionId.toString()}`];
  }

  async saveAuctionSalt(entry: PersistedAuctionSalt): Promise<void> {
    await this.mutate((state) => {
      state.auctionSalts[`${entry.agent}:${entry.auctionId}`] = entry;
    });
  }

  async enqueueLedgerEntry(entry: LedgerOutboxEntry): Promise<{ inserted: boolean; entry: LedgerOutboxEntry }> {
    return this.mutate((state) => {
      if (state.processedLedgerIds[entry.eventId]) {
        const existing = state.ledgerOutbox.find((e) => e.eventId === entry.eventId) ?? entry;
        return { inserted: false, entry: existing };
      }
      state.processedLedgerIds[entry.eventId] = true;
      state.ledgerOutbox.push(entry);
      return { inserted: true, entry };
    });
  }

  async updateLedgerEntryStatus(
    eventId: string,
    patch: Partial<Pick<LedgerOutboxEntry, "hcsStatus" | "hcsAttempts" | "hcsError" | "hcsReceiptStatus">>,
  ): Promise<void> {
    await this.mutate((state) => {
      const idx = state.ledgerOutbox.findIndex((e) => e.eventId === eventId);
      if (idx >= 0) {
        state.ledgerOutbox[idx] = { ...state.ledgerOutbox[idx], ...patch };
      }
    });
  }

  getPendingLedgerOutbox(): LedgerOutboxEntry[] {
    return this.read().ledgerOutbox.filter((e) => e.hcsStatus !== "published");
  }
}

export const defaultStore = new DurableStore();
