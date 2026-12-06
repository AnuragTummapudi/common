import { privateKeyToAccount } from "viem/accounts";
import { config, type AgentConfig, type AgentName } from "./config.js";
import { publicClient } from "./hedera.js";
import { summarizeLedger } from "./ledger.js";
import { advanceFeeBps, advanceOf, creditScore, getMember, maxAdvance, pendingPayout, readPool } from "./pool.js";
import { DurableStore, defaultStore } from "./store.js";
import { withRetry } from "./transactions.js";
import { calculateCumulativeContribution, WEIBARS_PER_TINYBAR, weibarsToTinybars } from "./units.js";

export type AgentStrategy = "conservative" | "growth" | "opportunistic";

export function strategyForAgent(name: string): AgentStrategy {
  switch (name.toLowerCase()) {
    case "atlas":
      return "conservative";
    case "echo":
      return "growth";
    case "nova":
      return "opportunistic";
    default:
      return "conservative";
  }
}

export function defaultReserveForStrategy(strategy: AgentStrategy): bigint {
  switch (strategy) {
    case "conservative":
      return 500_000n; // 0.005 HBAR essential operating reserve
    case "growth":
      return 200_000n; // 0.002 HBAR essential operating reserve
    case "opportunistic":
      return 300_000n; // 0.003 HBAR essential operating reserve
  }
}

export interface TreasuryAuctionView {
  round: bigint;
  auctionId: bigint;
  open: boolean;
  commitEndsAt: bigint;
  revealEndsAt: bigint;
  winner: `0x${string}`;
  discountBps: number;
  pendingPayoutTinybars: bigint;
  hasWon: boolean;
  memberActive: boolean;
}

export interface TreasurySnapshot {
  agent: string;
  address: `0x${string}`;
  strategy: AgentStrategy;
  capturedAt: number;
  // Wallet & cash breakdown (all tinybars)
  walletBalanceTinybars: bigint;
  essentialReserveTinybars: bigint;
  spendableLiquidityTinybars: bigint;
  // Debt & obligations
  outstandingPrincipalTinybars: bigint;
  outstandingFeesTinybars: bigint;
  totalDebtOwedTinybars: bigint;
  upcomingRepaymentTinybars: bigint;
  advanceDueAt: number;
  hasActiveAdvance: boolean;
  delinquent: boolean;
  // Earnings & ledger provenance (never conflating loans/internal payments with profit)
  verifiedExternalRevenueTinybars: bigint;
  unverifiedExternalRevenueTinybars: bigint;
  internalRevenueTinybars: bigint;
  settledRevenueTinybars: bigint;
  operatingExpensesTinybars: bigint;
  netOperatingProfitTinybars: bigint; // external total - expenses - financing/tx fees
  verifiedNetProfitTinybars: bigint; // strictly verified external - expenses - financing/tx fees
  poolContributionsConfirmedTinybars: bigint;
  poolContributionObligationTinybars: bigint;
  // Credit & pool capacity
  onchainCreditScore: number;
  onchainMaxAdvanceTinybars: bigint;
  advanceFeeBps: number;
  repaymentsCount: number;
  advancesTakenCount: number;
  onchainContributedTinybars: bigint;
  onchainReceivedTinybars: bigint;
  poolPotTinybars: bigint;
  poolLendableLiquidityTinybars: bigint;
  poolRemainingCapacityTinybars: bigint;
  // Auction & pending ops
  auction: TreasuryAuctionView;
  pendingOperationIds: string[];
}

export interface TreasuryDeps {
  store?: DurableStore;
  essentialReserveTinybars?: bigint;
  contributionBps?: number;
  getWalletBalanceTinybars?: (address: `0x${string}`) => Promise<bigint>;
  readPoolFn?: typeof readPool;
  readMemberFn?: typeof getMember;
  readScoreFn?: typeof creditScore;
  readMaxAdvanceFn?: typeof maxAdvance;
  readFeeBpsFn?: typeof advanceFeeBps;
  readAdvanceFn?: typeof advanceOf;
  readPendingPayoutFn?: typeof pendingPayout;
}

/**
 * Assemble an agent's complete treasury snapshot from live chain state and durable storage.
 * All monetary figures are exact bigint tinybars, separating wallet balance, essential reserves,
 * borrowed debt, and verified operating profit.
 */
export async function loadTreasurySnapshot(
  agent: Pick<AgentConfig, "name" | "privateKey"> & { address?: `0x${string}` },
  deps: TreasuryDeps = {},
): Promise<TreasurySnapshot> {
  const store = deps.store ?? defaultStore;
  const strategy = strategyForAgent(agent.name);
  const address = agent.address ?? privateKeyToAccount(agent.privateKey).address;
  const essentialReserveTinybars = deps.essentialReserveTinybars ?? defaultReserveForStrategy(strategy);

  const getBal =
    deps.getWalletBalanceTinybars ??
    (async (addr: `0x${string}`) => weibarsToTinybars(await withRetry(() => publicClient.getBalance({ address: addr })), "floor"));

  const [walletBalanceTinybars, pool, member, score, maxAdv, feeBps, adv, payout] = await Promise.all([
    getBal(address),
    (deps.readPoolFn ?? readPool)(),
    (deps.readMemberFn ?? getMember)(address),
    (deps.readScoreFn ?? creditScore)(address),
    (deps.readMaxAdvanceFn ?? maxAdvance)(address),
    (deps.readFeeBpsFn ?? advanceFeeBps)(address),
    (deps.readAdvanceFn ?? advanceOf)(address),
    (deps.readPendingPayoutFn ?? pendingPayout)(address),
  ]);

  const [active, contributed, received, repayments, advancesTaken, hasWon, delinquent] = member;
  const [principal, fee, repaid, dueAt, hasActiveAdvance] = adv;
  const totalOwedRaw = principal + fee > repaid ? principal + fee - repaid : 0n;
  const outstandingPrincipalTinybars =
    hasActiveAdvance ? (principal > repaid ? principal - repaid : 0n) : 0n;
  const outstandingFeesTinybars =
    hasActiveAdvance ? (totalOwedRaw > outstandingPrincipalTinybars ? totalOwedRaw - outstandingPrincipalTinybars : 0n) : 0n;
  const totalDebtOwedTinybars = hasActiveAdvance ? totalOwedRaw : 0n;

  const snap = store.read();
  const agentEntries = snap.ledgerOutbox.filter((e) => e.agent === agent.name);
  const ledgerSummary = summarizeLedger(agentEntries);
  const storeRev = store.getAgentRevenue(agent.name);
  const storeExpenses = store.getAgentExpenses(agent.name);

  // Use durable store as floor for revenue/expenses while honoring deduplicated ledger totals
  const verifiedExternalRevenueTinybars =
    ledgerSummary.verifiedExternalRevenueTinybars > storeRev.externalVerifiedTinybars
      ? ledgerSummary.verifiedExternalRevenueTinybars
      : storeRev.externalVerifiedTinybars;
  const unverifiedExternalRevenueTinybars =
    ledgerSummary.unverifiedExternalRevenueTinybars > storeRev.externalUnverifiedTinybars
      ? ledgerSummary.unverifiedExternalRevenueTinybars
      : storeRev.externalUnverifiedTinybars;
  const internalRevenueTinybars =
    ledgerSummary.internalRevenueTinybars > storeRev.internalTinybars
      ? ledgerSummary.internalRevenueTinybars
      : storeRev.internalTinybars;
  const settledRevenueTinybars =
    verifiedExternalRevenueTinybars + unverifiedExternalRevenueTinybars + internalRevenueTinybars;

  const operatingExpensesTinybars =
    ledgerSummary.operatingExpensesTinybars > storeExpenses ? ledgerSummary.operatingExpensesTinybars : storeExpenses;

  const totalFeesAndCosts =
    operatingExpensesTinybars + ledgerSummary.financingFeesTinybars + ledgerSummary.transactionFeesTinybars;
  const netOperatingProfitTinybars =
    verifiedExternalRevenueTinybars + unverifiedExternalRevenueTinybars - totalFeesAndCosts;
  const verifiedNetProfitTinybars = verifiedExternalRevenueTinybars - totalFeesAndCosts;

  const confirmedContrib = store.getConfirmedContribution(agent.name);
  const contribState = calculateCumulativeContribution(
    settledRevenueTinybars,
    deps.contributionBps ?? config.contributionBps,
    confirmedContrib,
  );

  const pendingOps = Object.values(snap.pendingOps).filter(
    (op) =>
      op.agent === agent.name &&
      (op.status === "prepared" || op.status === "submitted" || op.status === "pending" || op.status === "unknown"),
  );
  // Reserve any value already committed in pending outgoing ops
  const pendingOutgoingTinybars = pendingOps.reduce((sum, op) => {
    const w = BigInt(op.valueWeibars || "0");
    return sum + (w === 0n ? 0n : (w + WEIBARS_PER_TINYBAR - 1n) / WEIBARS_PER_TINYBAR);
  }, 0n);

  const uncommittedBalance =
    walletBalanceTinybars > pendingOutgoingTinybars ? walletBalanceTinybars - pendingOutgoingTinybars : 0n;
  const spendableLiquidityTinybars =
    uncommittedBalance > essentialReserveTinybars ? uncommittedBalance - essentialReserveTinybars : 0n;

  return {
    agent: agent.name,
    address,
    strategy,
    capturedAt: Date.now(),
    walletBalanceTinybars,
    essentialReserveTinybars,
    spendableLiquidityTinybars,
    outstandingPrincipalTinybars,
    outstandingFeesTinybars,
    totalDebtOwedTinybars,
    upcomingRepaymentTinybars: totalDebtOwedTinybars,
    advanceDueAt: Number(dueAt),
    hasActiveAdvance,
    delinquent: Boolean(delinquent),
    verifiedExternalRevenueTinybars,
    unverifiedExternalRevenueTinybars,
    internalRevenueTinybars,
    settledRevenueTinybars,
    operatingExpensesTinybars,
    netOperatingProfitTinybars,
    verifiedNetProfitTinybars,
    poolContributionsConfirmedTinybars: confirmedContrib,
    poolContributionObligationTinybars: contribState.remainingTinybars,
    onchainCreditScore: Number(score),
    onchainMaxAdvanceTinybars: maxAdv,
    advanceFeeBps: Number(feeBps),
    repaymentsCount: Number(repayments),
    advancesTakenCount: Number(advancesTaken),
    onchainContributedTinybars: contributed,
    onchainReceivedTinybars: received,
    poolPotTinybars: pool.potTinybars,
    poolLendableLiquidityTinybars: pool.lendableLiquidityTinybars,
    poolRemainingCapacityTinybars: pool.remainingLendingCapacityTinybars,
    auction: {
      round: pool.round,
      auctionId: pool.auctionId,
      open: pool.auctionOpen,
      commitEndsAt: pool.commitEndsAt,
      revealEndsAt: pool.revealEndsAt,
      winner: pool.winner,
      discountBps: Number(pool.discountBps),
      pendingPayoutTinybars: payout,
      hasWon: Boolean(hasWon),
      memberActive: Boolean(active),
    },
    pendingOperationIds: pendingOps.map((o) => o.opId),
  };
}
