import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export type RevenueClassification = "external_revenue" | "internal_revenue";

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

export interface AgentStateSnapshot {
  payments: Record<string, PaymentRecord>;
  revenueByAgent: Record<string, { externalTinybars: string; internalTinybars: string }>;
  expensesByAgent: Record<string, string>;
  contributionsByAgent: Record<string, { confirmedTinybars: string }>;
  pendingOps: Record<string, PendingTxOp>;
  auctionSalts: Record<string, PersistedAuctionSalt>;
  ledgerOutbox: LedgerOutboxEntry[];
  processedLedgerIds: Record<string, boolean>;
}

function emptyState(): AgentStateSnapshot {
  return {
    payments: {},
    revenueByAgent: {},
    expensesByAgent: {},
    contributionsByAgent: {},
    pendingOps: {},
    auctionSalts: {},
    ledgerOutbox: [],
    processedLedgerIds: {},
  };
}

export function resolveStateFile(customPath?: string): string {
  return customPath || process.env.COMMON_STATE_FILE || resolve(process.cwd(), "data/state.json");
}

const locks = new Map<string, Promise<unknown>>();

async function withFileLock<T>(filePath: string, fn: () => Promise<T> | T): Promise<T> {
  const prev = locks.get(filePath) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((r) => {
    release = r;
  });
  const chained = prev.then(() => current);
  locks.set(filePath, chained);
  await prev;
  try {
    return await fn();
  } finally {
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
    revenueByAgent: parsed.revenueByAgent ?? {},
    expensesByAgent: parsed.expensesByAgent ?? {},
    contributionsByAgent: parsed.contributionsByAgent ?? {},
    pendingOps: parsed.pendingOps ?? {},
    auctionSalts: parsed.auctionSalts ?? {},
    ledgerOutbox: parsed.ledgerOutbox ?? [],
    processedLedgerIds: parsed.processedLedgerIds ?? {},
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
      const rev = state.revenueByAgent[record.service] ?? { externalTinybars: "0", internalTinybars: "0" };
      const amt = BigInt(record.amountTinybars);
      if (record.classification === "external_revenue") {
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

  getAgentRevenue(agent: string): { externalTinybars: bigint; internalTinybars: bigint; totalTinybars: bigint } {
    const rev = this.read().revenueByAgent[agent];
    const externalTinybars = BigInt(rev?.externalTinybars ?? "0");
    const internalTinybars = BigInt(rev?.internalTinybars ?? "0");
    return { externalTinybars, internalTinybars, totalTinybars: externalTinybars + internalTinybars };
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
