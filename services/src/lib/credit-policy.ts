import type { AgentConfig } from "./config.js";
import { recordLedgerEvent } from "./ledger.js";
import { contribute, repayAdvance } from "./pool.js";
import { DurableStore, defaultStore, type RevenueAllocationRecord } from "./store.js";
import type { AgentStrategy, TreasurySnapshot } from "./treasury.js";
import { calculateBps, calculateCumulativeContribution } from "./units.js";

/**
 * Configurable prototype credit-policy weights and caps.
 * NOTE: These are heuristic governance parameters, NOT statistically calibrated PD/LGD models.
 */
export interface CreditPolicyParams {
  minOnchainScore: number;
  thinFileMaxScore: number;
  verifiedRevenueMultiplierBps: number; // e.g., 15_000 = 1.5x verified external revenue
  unverifiedExternalHaircutBps: number; // e.g., 2_500 = count 25% of unverified external revenue
  strategyCapTinybars: Record<AgentStrategy, bigint>;
  minVerifiedRevenueForFullCreditTinybars: bigint;
}

export const DEFAULT_CREDIT_POLICY: CreditPolicyParams = {
  minOnchainScore: 450,
  thinFileMaxScore: 550,
  verifiedRevenueMultiplierBps: 15_000,
  unverifiedExternalHaircutBps: 2_500,
  strategyCapTinybars: {
    conservative: 20_000_000n, // 0.20 HBAR
    growth: 50_000_000n, // 0.50 HBAR
    opportunistic: 35_000_000n, // 0.35 HBAR
  },
  minVerifiedRevenueForFullCreditTinybars: 100_000n, // 0.001 HBAR
};

export type RiskClassification =
  | "insufficient_history"
  | "low_risk"
  | "moderate_risk"
  | "elevated_risk"
  | "delinquent";

export type EvidenceConfidence = "none" | "low" | "medium" | "high";

export type RevenueQuality = "none" | "internal_only" | "unverified_external" | "verified_external";

export interface CreditAssessment {
  // On-chain ground truth (separated cleanly from off-chain limits)
  onchainScore: number;
  onchainMaxAdvanceTinybars: bigint;
  onchainFeeBps: number;
  // Off-chain deterministic underwriting metrics
  offchainRecommendedLimitTinybars: bigint;
  riskAdjustedCapacityTinybars: bigint;
  verifiedRevenueCapacityTinybars: bigint;
  availablePoolLiquidityTinybars: bigint;
  agentPolicyCapTinybars: bigint;
  opportunityShortfallCapTinybars: bigint | null;
  repaymentReliabilityBps: number | null; // null for thin-file/never-borrowed agents
  contributionReliabilityBps: number;
  revenueQuality: RevenueQuality;
  evidenceConfidence: EvidenceConfidence;
  riskClassification: RiskClassification;
  isThinFile: boolean;
  reasons: string[];
}

export function classifyRevenueQuality(treasury: Pick<
  TreasurySnapshot,
  "verifiedExternalRevenueTinybars" | "unverifiedExternalRevenueTinybars" | "internalRevenueTinybars"
>): RevenueQuality {
  if (treasury.verifiedExternalRevenueTinybars > 0n) return "verified_external";
  if (treasury.unverifiedExternalRevenueTinybars > 0n) return "unverified_external";
  if (treasury.internalRevenueTinybars > 0n) return "internal_only";
  return "none";
}

function minBigInt(...vals: bigint[]): bigint {
  return vals.reduce((a, b) => (a < b ? a : b));
}

/**
 * Deterministic conservative credit policy.
 * Separates on-chain credit metrics from off-chain risk-adjusted recommended lending capacity.
 * Never invents 100% repayment history when advancesTaken === 0 and never treats pool contributions
 * alone as proof of external commercial creditworthiness.
 */
export function assessCreditworthiness(
  treasury: TreasurySnapshot,
  opportunityShortfallTinybars?: bigint,
  policy: CreditPolicyParams = DEFAULT_CREDIT_POLICY,
): CreditAssessment {
  const reasons: string[] = [];
  const revenueQuality = classifyRevenueQuality(treasury);

  const advancesTaken = treasury.advancesTakenCount;
  const repayments = treasury.repaymentsCount;
  const repaymentReliabilityBps =
    advancesTaken === 0
      ? repayments > 0
        ? 10_000
        : null
      : Math.min(10_000, Math.round((repayments / advancesTaken) * 10_000));

  const totalRequiredContrib = treasury.poolContributionsConfirmedTinybars + treasury.poolContributionObligationTinybars;
  const contributionReliabilityBps =
    totalRequiredContrib === 0n
      ? treasury.onchainContributedTinybars > 0n
        ? 10_000
        : 0
      : Number((treasury.poolContributionsConfirmedTinybars * 10_000n) / totalRequiredContrib);

  const hasCommercialExternalRevenue =
    treasury.verifiedExternalRevenueTinybars > 0n || treasury.unverifiedExternalRevenueTinybars > 0n;
  const isThinFile = repayments === 0 && treasury.verifiedExternalRevenueTinybars === 0n;

  let evidenceConfidence: EvidenceConfidence = "none";
  if (repayments >= 2 && treasury.verifiedExternalRevenueTinybars >= policy.minVerifiedRevenueForFullCreditTinybars) {
    evidenceConfidence = "high";
  } else if (repayments >= 1 || treasury.verifiedExternalRevenueTinybars > 0n) {
    evidenceConfidence = "medium";
  } else if (hasCommercialExternalRevenue || treasury.onchainContributedTinybars > 0n) {
    evidenceConfidence = "low";
  }

  // Verified external revenue drives revenue-based borrowing capacity; internal builder revenue yields 0 external capacity
  const mult = BigInt(policy.verifiedRevenueMultiplierBps);
  const verifiedCap = (treasury.verifiedExternalRevenueTinybars * mult) / 10_000n;
  const unverifiedDiscounted = calculateBps(
    treasury.unverifiedExternalRevenueTinybars,
    policy.unverifiedExternalHaircutBps,
  );
  const unverifiedCap = (unverifiedDiscounted * mult) / 10_000n;
  const verifiedRevenueCapacityTinybars = verifiedCap + unverifiedCap;

  const availablePoolLiquidityTinybars = minBigInt(
    treasury.poolLendableLiquidityTinybars,
    treasury.poolRemainingCapacityTinybars,
  );
  const agentPolicyCapTinybars = policy.strategyCapTinybars[treasury.strategy];

  let riskClassification: RiskClassification = "moderate_risk";
  let riskMultiplierBps = 7_500;

  if (treasury.delinquent) {
    riskClassification = "delinquent";
    riskMultiplierBps = 0;
    reasons.push("Member is delinquent on-chain; credit limit frozen at 0.");
  } else if (!treasury.auction.memberActive) {
    riskClassification = "elevated_risk";
    riskMultiplierBps = 0;
    reasons.push("Wallet is not an active pool member.");
  } else if (isThinFile) {
    riskClassification = "insufficient_history";
    // Historical contribution alone without repaid advances or verified external revenue cannot unlock full credit
    riskMultiplierBps = treasury.unverifiedExternalRevenueTinybars > 0n ? 2_500 : 0;
    reasons.push("Insufficient repayment and verified external revenue history (thin-file).");
  } else if (treasury.onchainCreditScore < policy.minOnchainScore) {
    riskClassification = "elevated_risk";
    riskMultiplierBps = 2_500;
    reasons.push(`On-chain score ${treasury.onchainCreditScore} is below threshold ${policy.minOnchainScore}.`);
  } else if (
    (repaymentReliabilityBps === null || repaymentReliabilityBps >= 9_000) &&
    evidenceConfidence === "high" &&
    treasury.onchainCreditScore >= 600
  ) {
    riskClassification = "low_risk";
    riskMultiplierBps = 10_000;
  } else {
    riskClassification = "moderate_risk";
    riskMultiplierBps = 7_500;
  }

  if (revenueQuality === "internal_only") {
    reasons.push("Only internal builder revenue observed; external credit capacity remains 0.");
  }
  if (treasury.totalDebtOwedTinybars > 0n) {
    reasons.push(`Outstanding advance debt (${treasury.totalDebtOwedTinybars} tinybars) restricts additional borrowing.`);
  }

  const riskAdjustedCapacityTinybars =
    treasury.delinquent || treasury.hasActiveAdvance
      ? 0n
      : calculateBps(treasury.onchainMaxAdvanceTinybars, riskMultiplierBps);

  const bounds = [
    treasury.onchainMaxAdvanceTinybars,
    riskAdjustedCapacityTinybars,
    verifiedRevenueCapacityTinybars,
    availablePoolLiquidityTinybars,
    agentPolicyCapTinybars,
  ];
  if (opportunityShortfallTinybars !== undefined) {
    bounds.push(opportunityShortfallTinybars);
  }
  const offchainRecommendedLimitTinybars = minBigInt(...bounds);

  return {
    onchainScore: treasury.onchainCreditScore,
    onchainMaxAdvanceTinybars: treasury.onchainMaxAdvanceTinybars,
    onchainFeeBps: treasury.advanceFeeBps,
    offchainRecommendedLimitTinybars,
    riskAdjustedCapacityTinybars,
    verifiedRevenueCapacityTinybars,
    availablePoolLiquidityTinybars,
    agentPolicyCapTinybars,
    opportunityShortfallCapTinybars: opportunityShortfallTinybars ?? null,
    repaymentReliabilityBps,
    contributionReliabilityBps,
    revenueQuality,
    evidenceConfidence,
    riskClassification,
    isThinFile,
    reasons,
  };
}

export interface RevenueAllocationPlan {
  paymentId: string;
  confirmedPaymentTinybars: bigint;
  protectedReserveTinybars: bigint;
  deployableSurplusTinybars: bigint;
  plannedRepayTinybars: bigint;
  plannedContributeTinybars: bigint;
  retainedTinybars: bigint;
  unpaidContributionCarriedTinybars: bigint;
  alreadyAllocated: boolean;
}

/**
 * Compute deterministic, reserve-safe allocation of confirmed settled revenue.
 * Never violates essentialReserveTinybars, never over-repays debt, and carries unpaid
 * cumulative contributions forward if remaining liquidity is insufficient.
 */
export function computeRevenueAllocationPlan(params: {
  paymentId: string;
  confirmedPaymentTinybars: bigint;
  walletBalanceTinybars: bigint;
  essentialReserveTinybars: bigint;
  outstandingDebtTinybars: bigint;
  cumulativeRevenueTinybars: bigint;
  confirmedContributionTinybars: bigint;
  contributionBps: number;
  maxRepayShareBps?: number;
  alreadyAllocated?: boolean;
}): RevenueAllocationPlan {
  if (params.alreadyAllocated) {
    return {
      paymentId: params.paymentId,
      confirmedPaymentTinybars: params.confirmedPaymentTinybars,
      protectedReserveTinybars: params.essentialReserveTinybars,
      deployableSurplusTinybars: 0n,
      plannedRepayTinybars: 0n,
      plannedContributeTinybars: 0n,
      retainedTinybars: 0n,
      unpaidContributionCarriedTinybars: 0n,
      alreadyAllocated: true,
    };
  }

  const maxRepayShareBps = params.maxRepayShareBps ?? 5_000; // default 50% of deployable surplus
  const cashAboveReserve =
    params.walletBalanceTinybars > params.essentialReserveTinybars
      ? params.walletBalanceTinybars - params.essentialReserveTinybars
      : 0n;
  const deployableSurplusTinybars = minBigInt(params.confirmedPaymentTinybars, cashAboveReserve);

  // Step 1: Allocate toward outstanding debt up to configured % of deployable surplus
  const maxRepayBudget = calculateBps(deployableSurplusTinybars, maxRepayShareBps);
  const plannedRepayTinybars = minBigInt(params.outstandingDebtTinybars, maxRepayBudget, cashAboveReserve);

  // Step 2: Account for cumulative contribution obligation; carry forward if cash is insufficient
  const { remainingTinybars: requiredContribution } = calculateCumulativeContribution(
    params.cumulativeRevenueTinybars,
    params.contributionBps,
    params.confirmedContributionTinybars,
  );
  const cashAfterRepay = cashAboveReserve - plannedRepayTinybars;
  const surplusAfterRepay = deployableSurplusTinybars - plannedRepayTinybars;
  const plannedContributeTinybars = minBigInt(requiredContribution, cashAfterRepay, surplusAfterRepay);
  const unpaidContributionCarriedTinybars = requiredContribution - plannedContributeTinybars;
  const retainedTinybars = deployableSurplusTinybars - plannedRepayTinybars - plannedContributeTinybars;

  return {
    paymentId: params.paymentId,
    confirmedPaymentTinybars: params.confirmedPaymentTinybars,
    protectedReserveTinybars: params.essentialReserveTinybars,
    deployableSurplusTinybars,
    plannedRepayTinybars,
    plannedContributeTinybars,
    retainedTinybars,
    unpaidContributionCarriedTinybars,
    alreadyAllocated: false,
  };
}

export interface ExecuteAllocationDeps {
  store?: DurableStore;
  submitRepay?: (agent: AgentConfig, amountTinybars: bigint, opId: string) => Promise<{ hash?: string; status: string }>;
  submitContribute?: (agent: AgentConfig, amountTinybars: bigint, opId: string) => Promise<{ hash?: string; status: string }>;
  recordLedger?: typeof recordLedgerEvent;
}

/**
 * Agent-operated automated revenue allocation (idempotent per paymentId).
 * Note: Funds settle to the agent's wallet; repayment/contribution is executed autonomously by
 * the agent runtime and reconciled against confirmed Hedera txs (not contract-router forced).
 */
export async function executeRevenueAllocation(
  agent: AgentConfig,
  treasury: TreasurySnapshot,
  paymentId: string,
  confirmedPaymentTinybars: bigint,
  contributionBps = 1_000,
  maxRepayShareBps = 5_000,
  deps: ExecuteAllocationDeps = {},
): Promise<RevenueAllocationRecord> {
  const store = deps.store ?? defaultStore;
  const existing = store.getAllocation(paymentId);
  if (existing) return existing;

  const plan = computeRevenueAllocationPlan({
    paymentId,
    confirmedPaymentTinybars,
    walletBalanceTinybars: treasury.walletBalanceTinybars,
    essentialReserveTinybars: treasury.essentialReserveTinybars,
    outstandingDebtTinybars: treasury.totalDebtOwedTinybars,
    cumulativeRevenueTinybars: treasury.settledRevenueTinybars,
    confirmedContributionTinybars: treasury.poolContributionsConfirmedTinybars,
    contributionBps,
    maxRepayShareBps,
  });

  const ledgerFn = deps.recordLedger ?? recordLedgerEvent;
  let repaid = 0n;
  let contributed = 0n;
  let repayTx: string | undefined;
  let contributeTx: string | undefined;

  if (plan.plannedRepayTinybars > 0n) {
    const repayOpId = `alloc:repay:${agent.name}:${paymentId}`;
    const submitRepay =
      deps.submitRepay ?? ((ag, amt, id) => repayAdvance(ag.privateKey, amt, id, ag.name));
    const res = await submitRepay(agent, plan.plannedRepayTinybars, repayOpId);
    if ((res.status === "confirmed" || res.status === "reconciled") && res.hash) {
      repaid = plan.plannedRepayTinybars;
      repayTx = res.hash;
      const principalPart =
        repaid > treasury.outstandingPrincipalTinybars ? treasury.outstandingPrincipalTinybars : repaid;
      const feePart = repaid - principalPart;
      if (principalPart > 0n) {
        await ledgerFn(
          agent.accountId,
          agent.privateKey,
          {
            eventId: `alloc:principal:${paymentId}:${res.hash}`,
            relatedOperationId: repayOpId,
            classification: "principal_repayment",
            agent: agent.name,
            amountTinybars: principalPart,
            tx: res.hash,
            memo: `auto-repay principal from ${paymentId}`,
          },
          { store },
        );
      }
      if (feePart > 0n) {
        await ledgerFn(
          agent.accountId,
          agent.privateKey,
          {
            eventId: `alloc:fee:${paymentId}:${res.hash}`,
            relatedOperationId: repayOpId,
            classification: "financing_fee",
            agent: agent.name,
            amountTinybars: feePart,
            tx: res.hash,
            memo: `auto-repay fee from ${paymentId}`,
          },
          { store },
        );
      }
    }
  }

  if (plan.plannedContributeTinybars > 0n) {
    const contribOpId = `alloc:contribute:${agent.name}:${paymentId}`;
    const submitContrib =
      deps.submitContribute ?? ((ag, amt, id) => contribute(ag.privateKey, amt, id, ag.name));
    const res = await submitContrib(agent, plan.plannedContributeTinybars, contribOpId);
    if ((res.status === "confirmed" || res.status === "reconciled") && res.hash) {
      contributed = plan.plannedContributeTinybars;
      contributeTx = res.hash;
      await store.addConfirmedContribution(agent.name, contributed);
      await ledgerFn(
        agent.accountId,
        agent.privateKey,
        {
          eventId: `alloc:contrib:${paymentId}:${res.hash}`,
          relatedOperationId: contribOpId,
          classification: "pool_contribution",
          agent: agent.name,
          amountTinybars: contributed,
          tx: res.hash,
          memo: `auto-contribute from ${paymentId}`,
        },
        { store },
      );
    }
  }

  const record: RevenueAllocationRecord = {
    allocationId: `alloc:${paymentId}`,
    agent: agent.name,
    paymentId,
    confirmedPaymentTinybars: confirmedPaymentTinybars.toString(),
    repaidTinybars: repaid.toString(),
    contributedTinybars: contributed.toString(),
    retainedTinybars: (plan.deployableSurplusTinybars - repaid - contributed).toString(),
    unpaidContributionCarriedTinybars: (
      plan.unpaidContributionCarriedTinybars +
      (plan.plannedContributeTinybars - contributed)
    ).toString(),
    repayTx,
    contributeTx,
    status: repaid === plan.plannedRepayTinybars && contributed === plan.plannedContributeTinybars ? "completed" : "partial",
    createdAt: Date.now(),
  };

  const saved = await store.recordAllocation(record);
  return saved.record;
}
