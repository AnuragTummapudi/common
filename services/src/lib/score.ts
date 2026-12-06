import { privateKeyToAccount } from "viem/accounts";
import { publicClient } from "./hedera.js";
import { poolAbi } from "./abi.js";
import { poolAddress, readPool } from "./pool.js";
import { withRetry } from "./transactions.js";
import { DurableStore, defaultStore } from "./store.js";
import { summarizeLedger } from "./ledger.js";
import {
  assessCreditworthiness,
  type EvidenceConfidence,
  type RevenueQuality,
  type RiskClassification,
} from "./credit-policy.js";
import { defaultReserveForStrategy, strategyForAgent, type TreasurySnapshot } from "./treasury.js";

export interface ScoreReport {
  agent: `0x${string}`;
  score: number;
  limit: string; // tinybars (8 decimals)
  feeBps: number;
  contributed: string; // tinybars (8 decimals)
  received: string; // tinybars (8 decimals)
  repayments: number;
  advances: number;
  delinquent: boolean;
  updatedAt: number;
  validUntil?: number;
}

export interface SignedScorePayload {
  agent: `0x${string}`;
  score: number;
  limit: string;
  feeBps: number;
  updatedAt: number;
}

export interface CounterpartyIntelligence {
  memberActive: boolean;
  outstandingDebtTinybars: string;
  repaymentReliabilityBps: number | null;
  verifiedSettlementsCount: number;
  verifiedExternalRevenueTinybars: string;
  unverifiedExternalRevenueTinybars: string;
  internalRevenueTinybars: string;
  revenueQuality: RevenueQuality;
  offchainRecommendedLimitTinybars: string;
  riskClassification: RiskClassification;
  evidenceConfidence: EvidenceConfidence;
  isThinFile: boolean;
  dataFreshnessSec: number;
  validUntil: number;
  lastSettlementTx: string | null;
}

const DOMAIN_NAME = "CommonScore";
const DOMAIN_VERSION = "1";
export const DEFAULT_SCORE_TTL_SECONDS = 300;

export function scoreDomain() {
  return {
    name: DOMAIN_NAME,
    version: DOMAIN_VERSION,
    chainId: 296,
    verifyingContract: poolAddress(),
  } as const;
}

export const scoreTypes = {
  Score: [
    { name: "agent", type: "address" },
    { name: "score", type: "uint256" },
    { name: "limit", type: "uint256" },
    { name: "feeBps", type: "uint256" },
    { name: "updatedAt", type: "uint256" },
  ],
} as const;

export async function computeScore(agent: `0x${string}`): Promise<ScoreReport> {
  const address = poolAddress();
  const [score, limit, feeBps, member] = await withRetry(() =>
    Promise.all([
      publicClient.readContract({ address, abi: poolAbi, functionName: "creditScore", args: [agent] }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "maxAdvance", args: [agent] }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "advanceFeeBps", args: [agent] }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "getMember", args: [agent] }),
    ]),
  );
  const [active, contributed, received, repayments, advancesTaken, , delinquent] = member;
  const nowSec = Math.floor(Date.now() / 1000);

  return {
    agent,
    score: Number(score),
    limit: limit.toString(),
    feeBps: Number(feeBps),
    contributed: contributed.toString(),
    received: received.toString(),
    repayments: Number(repayments),
    advances: Number(advancesTaken),
    delinquent: Boolean(delinquent) || !active,
    updatedAt: nowSec,
    validUntil: nowSec + DEFAULT_SCORE_TTL_SECONDS,
  };
}

/**
 * Assemble verifiable counterparty intelligence strictly from real store, ledger, and on-chain evidence.
 * Returns "insufficient_history" when evidence is thin-file — never fabricates stats or payments.
 */
export async function buildSupplementaryIntelligence(
  report: ScoreReport,
  opts: {
    store?: DurableStore;
    agentLabel?: string;
    poolLendableLiquidityTinybars?: bigint;
    poolRemainingCapacityTinybars?: bigint;
    outstandingDebtTinybars?: bigint;
  } = {},
): Promise<CounterpartyIntelligence> {
  const store = opts.store ?? defaultStore;
  const snap = store.read();
  const nowSec = Math.floor(Date.now() / 1000);

  // Resolve matching store payments by service label or payTo/payer history if known
  const label = opts.agentLabel;
  const matchedPayments = Object.values(snap.payments).filter(
    (p) => !label || p.service.toLowerCase() === label.toLowerCase(),
  );
  const verifiedSettlements = matchedPayments.filter((p) => p.classification === "external_verified");
  const lastSettlement =
    matchedPayments.length > 0
      ? [...matchedPayments].sort((a, b) => b.settledAt - a.settledAt)[0]
      : undefined;

  const agentLedger = snap.ledgerOutbox.filter(
    (e) => !label || e.agent.toLowerCase() === label.toLowerCase(),
  );
  const summary = summarizeLedger(agentLedger);
  const storeRev = label
    ? store.getAgentRevenue(label)
    : {
        externalVerifiedTinybars: verifiedSettlements.reduce((s, p) => s + BigInt(p.amountTinybars), 0n),
        externalUnverifiedTinybars: matchedPayments
          .filter((p) => p.classification === "external_unverified" || p.classification === "external_revenue")
          .reduce((s, p) => s + BigInt(p.amountTinybars), 0n),
        externalTinybars: 0n,
        internalTinybars: matchedPayments
          .filter((p) => p.classification === "internal_revenue")
          .reduce((s, p) => s + BigInt(p.amountTinybars), 0n),
        totalTinybars: 0n,
      };

  const verifiedExternal =
    summary.verifiedExternalRevenueTinybars > storeRev.externalVerifiedTinybars
      ? summary.verifiedExternalRevenueTinybars
      : storeRev.externalVerifiedTinybars;
  const unverifiedExternal =
    summary.unverifiedExternalRevenueTinybars > storeRev.externalUnverifiedTinybars
      ? summary.unverifiedExternalRevenueTinybars
      : storeRev.externalUnverifiedTinybars;
  const internalRev =
    summary.internalRevenueTinybars > storeRev.internalTinybars
      ? summary.internalRevenueTinybars
      : storeRev.internalTinybars;

  let poolLendable = opts.poolLendableLiquidityTinybars;
  let poolRemaining = opts.poolRemainingCapacityTinybars;
  let outstandingDebt = opts.outstandingDebtTinybars ?? 0n;
  let memberActive = !report.delinquent;

  if (poolLendable === undefined || poolRemaining === undefined) {
    try {
      const [pool, adv, member] = await Promise.all([
        readPool(),
        withRetry(() =>
          publicClient.readContract({
            address: poolAddress(),
            abi: poolAbi,
            functionName: "advanceOf",
            args: [report.agent],
          }),
        ),
        withRetry(() =>
          publicClient.readContract({
            address: poolAddress(),
            abi: poolAbi,
            functionName: "getMember",
            args: [report.agent],
          }),
        ),
      ]);
      poolLendable = pool.lendableLiquidityTinybars;
      poolRemaining = pool.remainingLendingCapacityTinybars;
      memberActive = Boolean(member[0]);
      outstandingDebt = adv[4] && adv[0] + adv[1] > adv[2] ? adv[0] + adv[1] - adv[2] : 0n;
    } catch {
      poolLendable = poolLendable ?? BigInt(report.limit);
      poolRemaining = poolRemaining ?? BigInt(report.limit);
    }
  }

  const strategy = strategyForAgent(label ?? "atlas");
  const syntheticTreasury: TreasurySnapshot = {
    agent: label ?? report.agent,
    address: report.agent,
    strategy,
    capturedAt: nowSec * 1000,
    walletBalanceTinybars: 0n,
    essentialReserveTinybars: defaultReserveForStrategy(strategy),
    spendableLiquidityTinybars: 0n,
    outstandingPrincipalTinybars: outstandingDebt,
    outstandingFeesTinybars: 0n,
    totalDebtOwedTinybars: outstandingDebt,
    upcomingRepaymentTinybars: outstandingDebt,
    advanceDueAt: 0,
    hasActiveAdvance: outstandingDebt > 0n,
    delinquent: report.delinquent,
    verifiedExternalRevenueTinybars: verifiedExternal,
    unverifiedExternalRevenueTinybars: unverifiedExternal,
    internalRevenueTinybars: internalRev,
    settledRevenueTinybars: verifiedExternal + unverifiedExternal + internalRev,
    operatingExpensesTinybars: summary.operatingExpensesTinybars,
    netOperatingProfitTinybars: summary.netOperatingProfitTinybars,
    verifiedNetProfitTinybars: summary.verifiedNetOperatingProfitTinybars,
    poolContributionsConfirmedTinybars: label ? store.getConfirmedContribution(label) : BigInt(report.contributed),
    poolContributionObligationTinybars: 0n,
    onchainCreditScore: report.score,
    onchainMaxAdvanceTinybars: BigInt(report.limit),
    advanceFeeBps: report.feeBps,
    repaymentsCount: report.repayments,
    advancesTakenCount: report.advances,
    onchainContributedTinybars: BigInt(report.contributed),
    onchainReceivedTinybars: BigInt(report.received),
    poolPotTinybars: poolLendable,
    poolLendableLiquidityTinybars: poolLendable,
    poolRemainingCapacityTinybars: poolRemaining,
    auction: {
      round: 0n,
      auctionId: 0n,
      open: false,
      commitEndsAt: 0n,
      revealEndsAt: 0n,
      winner: "0x0000000000000000000000000000000000000000",
      discountBps: 0,
      pendingPayoutTinybars: 0n,
      hasWon: false,
      memberActive,
    },
    pendingOperationIds: [],
  };

  const assessment = assessCreditworthiness(syntheticTreasury);
  const lastUpdatedTs = lastSettlement ? Math.floor(lastSettlement.settledAt / 1000) : report.updatedAt;
  const freshness = Math.max(0, nowSec - lastUpdatedTs);
  const validUntil = report.validUntil ?? report.updatedAt + DEFAULT_SCORE_TTL_SECONDS;

  return {
    memberActive,
    outstandingDebtTinybars: outstandingDebt.toString(),
    repaymentReliabilityBps: assessment.repaymentReliabilityBps,
    verifiedSettlementsCount: verifiedSettlements.length,
    verifiedExternalRevenueTinybars: verifiedExternal.toString(),
    unverifiedExternalRevenueTinybars: unverifiedExternal.toString(),
    internalRevenueTinybars: internalRev.toString(),
    revenueQuality: assessment.revenueQuality,
    offchainRecommendedLimitTinybars: assessment.offchainRecommendedLimitTinybars.toString(),
    riskClassification: assessment.riskClassification,
    evidenceConfidence: assessment.evidenceConfidence,
    isThinFile: assessment.isThinFile,
    dataFreshnessSec: freshness,
    validUntil,
    lastSettlementTx: lastSettlement?.transaction ?? null,
  };
}

export async function signScore(report: ScoreReport, privateKey: `0x${string}`) {
  const account = privateKeyToAccount(privateKey);
  const signature = await account.signTypedData({
    domain: scoreDomain(),
    types: scoreTypes,
    primaryType: "Score",
    message: {
      agent: report.agent,
      score: BigInt(report.score),
      limit: BigInt(report.limit),
      feeBps: BigInt(report.feeBps),
      updatedAt: BigInt(report.updatedAt),
    },
  });
  return { issuer: account.address, signature };
}
