import {
  assessCreditworthiness,
  type CreditAssessment,
} from "./credit-policy.js";
import {
  evaluateOpportunity,
  type FinancialOpportunity,
  type OpportunityEvaluation,
  type OpportunityPolicyBounds,
} from "./opportunity.js";
import type { AgentStrategy, TreasurySnapshot } from "./treasury.js";
import { calculateBps } from "./units.js";

export const ALLOWED_DECISION_ACTIONS = [
  "BORROW",
  "REPAY",
  "BID",
  "CONTRIBUTE",
  "WITHDRAW",
  "HOLD",
  "REJECT_OPPORTUNITY",
] as const;

export type DecisionActionType = (typeof ALLOWED_DECISION_ACTIONS)[number];

export type ProposalRiskClassification = "low" | "moderate" | "elevated" | "unacceptable";

export interface AiDecisionProposal {
  decisionId: string;
  action: DecisionActionType;
  amountTinybars: string;
  targetId?: string;
  discountBps?: number;
  expectedBenefitTinybars: string;
  riskClassification: ProposalRiskClassification;
  justification: string;
  expiresAt: number;
  inputRefs: string[];
}

export interface StrategyPolicy {
  strategy: AgentStrategy;
  minReserveTinybars: bigint;
  maxBorrowCapTinybars: bigint;
  maxAdvanceFeeBps: number;
  minOnchainScore: number;
  maxCombinedRiskBps: number;
  maxFeeToRevenueBps: number;
  minExpectedProfitTinybars: bigint;
  maxAuctionDiscountBps: number;
  preferRepayOverBorrow: boolean;
  preferAuctionOverBorrow: boolean;
}

const STRATEGY_POLICIES: Record<AgentStrategy, StrategyPolicy> = {
  conservative: {
    strategy: "conservative",
    minReserveTinybars: 500_000n,
    maxBorrowCapTinybars: 10_000_000n,
    maxAdvanceFeeBps: 900,
    minOnchainScore: 500,
    maxCombinedRiskBps: 1_500,
    maxFeeToRevenueBps: 1_000,
    minExpectedProfitTinybars: 20_000n,
    maxAuctionDiscountBps: 3_500,
    preferRepayOverBorrow: true,
    preferAuctionOverBorrow: false,
  },
  growth: {
    strategy: "growth",
    minReserveTinybars: 200_000n,
    maxBorrowCapTinybars: 50_000_000n,
    maxAdvanceFeeBps: 1_100,
    minOnchainScore: 450,
    maxCombinedRiskBps: 3_000,
    maxFeeToRevenueBps: 2_000,
    minExpectedProfitTinybars: 10_000n,
    maxAuctionDiscountBps: 4_000,
    preferRepayOverBorrow: false,
    preferAuctionOverBorrow: false,
  },
  opportunistic: {
    strategy: "opportunistic",
    minReserveTinybars: 300_000n,
    maxBorrowCapTinybars: 30_000_000n,
    maxAdvanceFeeBps: 1_100,
    minOnchainScore: 450,
    maxCombinedRiskBps: 2_500,
    maxFeeToRevenueBps: 1_500,
    minExpectedProfitTinybars: 15_000n,
    maxAuctionDiscountBps: 4_500,
    preferRepayOverBorrow: false,
    preferAuctionOverBorrow: true,
  },
};

export function getStrategyPolicy(strategy: AgentStrategy): StrategyPolicy {
  return STRATEGY_POLICIES[strategy];
}

export interface PolicyEvaluationContext {
  treasury: TreasurySnapshot;
  opportunities: FinancialOpportunity[];
  nowUnix?: number;
  policyOverride?: Partial<StrategyPolicy>;
}

export interface GuardrailEnforcementResult {
  approved: boolean;
  finalAction: DecisionActionType;
  amountTinybars: bigint;
  discountBps?: number;
  targetId?: string;
  rejectionReasons: string[];
  checks: Record<string, boolean>;
  opportunityEvaluation?: OpportunityEvaluation;
  creditAssessment: CreditAssessment;
  strategyPolicy: StrategyPolicy;
}

const FORBIDDEN_AI_KEYS = new Set(["to", "target", "destination", "calldata", "data", "privateKey", "spendingLimit"]);

/**
 * Strict schema check for AI-proposed financial decisions.
 * Rejects malformed types, non-bigint decimal strings, expired/invalid bounds, or injected execution fields.
 */
export function validateProposalSchema(raw: unknown): { ok: true; proposal: AiDecisionProposal } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "AI proposal must be a JSON object" };
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_AI_KEYS.has(key)) {
      return { ok: false, error: `Forbidden execution override field in AI proposal: ${key}` };
    }
  }
  if (typeof obj.decisionId !== "string" || obj.decisionId.trim().length < 3 || obj.decisionId.length > 128) {
    return { ok: false, error: "Invalid decisionId" };
  }
  if (typeof obj.action !== "string" || !(ALLOWED_DECISION_ACTIONS as readonly string[]).includes(obj.action)) {
    return { ok: false, error: `Unsupported action: ${String(obj.action)}` };
  }
  if (typeof obj.amountTinybars !== "string" || !/^\d+$/.test(obj.amountTinybars)) {
    return { ok: false, error: `amountTinybars must be a non-negative integer decimal string, got ${String(obj.amountTinybars)}` };
  }
  if (typeof obj.expectedBenefitTinybars !== "string" || !/^-?\d+$/.test(obj.expectedBenefitTinybars)) {
    return { ok: false, error: "expectedBenefitTinybars must be an integer decimal string" };
  }
  const allowedRisks = ["low", "moderate", "elevated", "unacceptable"];
  if (typeof obj.riskClassification !== "string" || !allowedRisks.includes(obj.riskClassification)) {
    return { ok: false, error: `Invalid riskClassification: ${String(obj.riskClassification)}` };
  }
  if (typeof obj.justification !== "string" || obj.justification.trim().length === 0 || obj.justification.length > 500) {
    return { ok: false, error: "justification must be a concise non-empty string (<= 500 chars)" };
  }
  if (typeof obj.expiresAt !== "number" || !Number.isFinite(obj.expiresAt) || obj.expiresAt <= 0) {
    return { ok: false, error: "expiresAt must be a positive unix timestamp in seconds" };
  }
  if (!Array.isArray(obj.inputRefs) || obj.inputRefs.some((r) => typeof r !== "string")) {
    return { ok: false, error: "inputRefs must be an array of strings" };
  }
  if (obj.targetId !== undefined && typeof obj.targetId !== "string") {
    return { ok: false, error: "targetId must be a string if present" };
  }
  if (obj.discountBps !== undefined && (typeof obj.discountBps !== "number" || !Number.isInteger(obj.discountBps) || obj.discountBps < 0 || obj.discountBps > 10_000)) {
    return { ok: false, error: "discountBps must be an integer between 0 and 10000" };
  }

  return {
    ok: true,
    proposal: {
      decisionId: obj.decisionId.trim(),
      action: obj.action as DecisionActionType,
      amountTinybars: obj.amountTinybars,
      targetId: obj.targetId,
      discountBps: obj.discountBps,
      expectedBenefitTinybars: obj.expectedBenefitTinybars,
      riskClassification: obj.riskClassification as ProposalRiskClassification,
      justification: obj.justification.trim(),
      expiresAt: Math.floor(obj.expiresAt),
      inputRefs: obj.inputRefs as string[],
    },
  };
}

export function evaluateAuctionOption(
  treasury: TreasurySnapshot,
  policy: StrategyPolicy,
  nowUnix: number,
  discountBps?: number,
): { feasible: boolean; discountBps: number; expectedNetGainTinybars: bigint; reason: string } {
  const auction = treasury.auction;
  if (!auction.open) {
    return { feasible: false, discountBps: 0, expectedNetGainTinybars: 0n, reason: "Auction is not open." };
  }
  if (!auction.memberActive || auction.hasWon || treasury.delinquent) {
    return { feasible: false, discountBps: 0, expectedNetGainTinybars: 0n, reason: "Agent is ineligible to bid in this auction." };
  }
  if (BigInt(nowUnix) >= auction.commitEndsAt) {
    return { feasible: false, discountBps: 0, expectedNetGainTinybars: 0n, reason: "Auction commit window has closed." };
  }
  if (treasury.poolPotTinybars === 0n) {
    return { feasible: false, discountBps: 0, expectedNetGainTinybars: 0n, reason: "Auction pot is empty." };
  }
  const chosenBps = discountBps ?? Math.min(policy.maxAuctionDiscountBps, 2_500);
  if (chosenBps <= 0 || chosenBps > policy.maxAuctionDiscountBps || chosenBps > 5_000) {
    return {
      feasible: false,
      discountBps: chosenBps,
      expectedNetGainTinybars: 0n,
      reason: `Discount ${chosenBps} bps exceeds safe limit (${Math.min(policy.maxAuctionDiscountBps, 5_000)} bps).`,
    };
  }
  const payout = calculateBps(treasury.poolPotTinybars, 10_000 - chosenBps);
  const feeEquivalent = calculateBps(payout, treasury.advanceFeeBps);
  return {
    feasible: payout > feeEquivalent,
    discountBps: chosenBps,
    expectedNetGainTinybars: payout,
    reason: `Auction payout ${payout} tinybars at ${chosenBps} bps discount.`,
  };
}

/**
 * Enforce shared mandatory financial safety rules and agent strategy guardrails.
 * AI proposals are strictly advisory; this deterministic gate always owns final authorization.
 */
export function validateAndEnforceProposal(
  proposal: AiDecisionProposal,
  ctx: PolicyEvaluationContext,
): GuardrailEnforcementResult {
  const nowUnix = ctx.nowUnix ?? Math.floor(Date.now() / 1000);
  const basePolicy = getStrategyPolicy(ctx.treasury.strategy);
  const policy: StrategyPolicy = { ...basePolicy, ...ctx.policyOverride };
  const amount = BigInt(proposal.amountTinybars);
  const rejectionReasons: string[] = [];
  const checks: Record<string, boolean> = {};

  checks.notExpired = proposal.expiresAt > nowUnix;
  if (!checks.notExpired) {
    rejectionReasons.push(`Proposal ${proposal.decisionId} expired at ${proposal.expiresAt} (now=${nowUnix}).`);
  }

  const matchedOpportunity = proposal.targetId
    ? ctx.opportunities.find((o) => o.opportunityId === proposal.targetId)
    : undefined;

  const oppBounds: OpportunityPolicyBounds = {
    minProfitTinybars: policy.minExpectedProfitTinybars,
    maxCombinedRiskBps: policy.maxCombinedRiskBps,
    maxFeeToRevenueBps: policy.maxFeeToRevenueBps,
    allowSpeculativeDemand: false,
    nowUnix,
  };

  const oppEval = matchedOpportunity
    ? evaluateOpportunity(ctx.treasury, matchedOpportunity, oppBounds)
    : undefined;

  const creditAssessment = assessCreditworthiness(
    ctx.treasury,
    oppEval ? oppEval.requiredAdvanceTinybars : undefined,
  );

  // Strategy invariant: never deplete essential operating reserve on outgoing actions
  const effectiveReserve =
    ctx.treasury.essentialReserveTinybars > policy.minReserveTinybars
      ? ctx.treasury.essentialReserveTinybars
      : policy.minReserveTinybars;
  const maxSpendable =
    ctx.treasury.walletBalanceTinybars > effectiveReserve
      ? ctx.treasury.walletBalanceTinybars - effectiveReserve
      : 0n;

  if (proposal.action === "BORROW") {
    checks.hasOpportunity = Boolean(matchedOpportunity && oppEval);
    if (!matchedOpportunity || !oppEval) {
      rejectionReasons.push("BORROW requires a valid opportunity targetId.");
    }
    checks.amountPositive = amount > 0n;
    if (!checks.amountPositive) {
      rejectionReasons.push("BORROW amount must be greater than zero.");
    }
    checks.notDelinquent = !ctx.treasury.delinquent;
    if (!checks.notDelinquent) {
      rejectionReasons.push("Agent is delinquent on-chain.");
    }
    checks.noActiveAdvance = !ctx.treasury.hasActiveAdvance;
    if (!checks.noActiveAdvance) {
      rejectionReasons.push("Agent already has an open advance.");
    }
    checks.scoreAboveFloor = ctx.treasury.onchainCreditScore >= policy.minOnchainScore;
    if (!checks.scoreAboveFloor) {
      rejectionReasons.push(
        `On-chain score ${ctx.treasury.onchainCreditScore} below strategy floor ${policy.minOnchainScore}.`,
      );
    }
    checks.feeWithinCeiling = ctx.treasury.advanceFeeBps <= policy.maxAdvanceFeeBps;
    if (!checks.feeWithinCeiling) {
      rejectionReasons.push(
        `Financing fee ${ctx.treasury.advanceFeeBps} bps exceeds strategy ceiling ${policy.maxAdvanceFeeBps} bps.`,
      );
    }
    if (oppEval) {
      checks.opportunityEligible = oppEval.eligible;
      if (!oppEval.eligible) {
        rejectionReasons.push(...oppEval.rejectionReasons);
      }
      checks.noOverBorrowing = amount <= oppEval.requiredAdvanceTinybars;
      if (!checks.noOverBorrowing) {
        rejectionReasons.push(
          `AI proposed borrow ${amount} exceeds opportunity capital shortage ${oppEval.requiredAdvanceTinybars}.`,
        );
      }
    }
    checks.withinOffchainCredit = amount <= creditAssessment.offchainRecommendedLimitTinybars;
    if (!checks.withinOffchainCredit) {
      rejectionReasons.push(
        `Proposed borrow ${amount} exceeds off-chain recommended limit ${creditAssessment.offchainRecommendedLimitTinybars}.`,
      );
    }
    checks.withinStrategyCap = amount <= policy.maxBorrowCapTinybars;
    if (!checks.withinStrategyCap) {
      rejectionReasons.push(
        `Proposed borrow ${amount} exceeds strategy cap ${policy.maxBorrowCapTinybars}.`,
      );
    }
    checks.withinPoolLiquidity =
      amount <= ctx.treasury.poolLendableLiquidityTinybars && amount <= ctx.treasury.poolRemainingCapacityTinybars;
    if (!checks.withinPoolLiquidity) {
      rejectionReasons.push("Proposed borrow exceeds pool lendable liquidity or exposure capacity.");
    }
  } else if (proposal.action === "REPAY") {
    checks.hasActiveAdvance = ctx.treasury.hasActiveAdvance && ctx.treasury.totalDebtOwedTinybars > 0n;
    if (!checks.hasActiveAdvance) {
      rejectionReasons.push("No active advance owed to repay.");
    }
    checks.amountPositive = amount > 0n;
    checks.doesNotOverRepay = amount <= ctx.treasury.totalDebtOwedTinybars;
    checks.preservesReserve = amount <= maxSpendable;
    if (!checks.amountPositive) rejectionReasons.push("REPAY amount must be positive.");
    if (!checks.doesNotOverRepay) rejectionReasons.push("REPAY amount exceeds outstanding debt.");
    if (!checks.preservesReserve) rejectionReasons.push("REPAY would violate essential operating reserve.");
  } else if (proposal.action === "CONTRIBUTE") {
    checks.amountPositive = amount > 0n;
    checks.preservesReserve = amount <= maxSpendable;
    if (!checks.amountPositive) rejectionReasons.push("CONTRIBUTE amount must be positive.");
    if (!checks.preservesReserve) rejectionReasons.push("CONTRIBUTE would violate essential operating reserve.");
  } else if (proposal.action === "WITHDRAW") {
    checks.hasPendingPayout = ctx.treasury.auction.pendingPayoutTinybars > 0n;
    checks.withinPayout = amount > 0n && amount <= ctx.treasury.auction.pendingPayoutTinybars;
    if (!checks.hasPendingPayout) rejectionReasons.push("No pending auction payout to withdraw.");
    if (!checks.withinPayout) rejectionReasons.push("WITHDRAW amount exceeds pending payout.");
  } else if (proposal.action === "BID") {
    const auctionEval = evaluateAuctionOption(ctx.treasury, policy, nowUnix, proposal.discountBps);
    checks.auctionFeasible = auctionEval.feasible;
    checks.zeroValueCommit = amount === 0n;
    if (!auctionEval.feasible) rejectionReasons.push(auctionEval.reason);
    if (!checks.zeroValueCommit) rejectionReasons.push("Sealed commit BID must have amountTinybars=0 (discount goes in discountBps).");
  } else {
    // HOLD or REJECT_OPPORTUNITY
    checks.zeroAmountForNonTx = amount === 0n;
    if (!checks.zeroAmountForNonTx) {
      rejectionReasons.push(`${proposal.action} must specify amountTinybars="0".`);
    }
  }

  const approved = rejectionReasons.length === 0;
  return {
    approved,
    finalAction: approved
      ? proposal.action
      : matchedOpportunity && proposal.action === "BORROW"
        ? "REJECT_OPPORTUNITY"
        : "HOLD",
    amountTinybars: approved ? amount : 0n,
    discountBps: proposal.discountBps,
    targetId: proposal.targetId,
    rejectionReasons,
    checks,
    opportunityEvaluation: oppEval,
    creditAssessment,
    strategyPolicy: policy,
  };
}

/**
 * Deterministic policy engine used both as standalone fallback (when no AI credentials
 * exist) and as a benchmark comparator across Conservative, Growth, and Opportunistic agents.
 */
export function buildDeterministicProposal(ctx: PolicyEvaluationContext): AiDecisionProposal {
  const nowUnix = ctx.nowUnix ?? Math.floor(Date.now() / 1000);
  const policy = { ...getStrategyPolicy(ctx.treasury.strategy), ...ctx.policyOverride };
  const decisionId = `det:${ctx.treasury.agent}:${nowUnix}`;
  const expiresAt = nowUnix + 300;
  const maxSpendable =
    ctx.treasury.walletBalanceTinybars > policy.minReserveTinybars
      ? ctx.treasury.walletBalanceTinybars - policy.minReserveTinybars
      : 0n;

  // 1. Always withdraw claimable auction payouts first
  if (ctx.treasury.auction.pendingPayoutTinybars > 0n) {
    return {
      decisionId,
      action: "WITHDRAW",
      amountTinybars: ctx.treasury.auction.pendingPayoutTinybars.toString(),
      targetId: `auction:${ctx.treasury.auction.auctionId}`,
      expectedBenefitTinybars: ctx.treasury.auction.pendingPayoutTinybars.toString(),
      riskClassification: "low",
      justification: `Pending auction payout of ${ctx.treasury.auction.pendingPayoutTinybars} tinybars is ready to claim.`,
      expiresAt,
      inputRefs: ["treasury.auction.pendingPayoutTinybars"],
    };
  }

  // 2. Conservative policy prioritizes clearing active debt before new commitments
  if (
    policy.preferRepayOverBorrow &&
    ctx.treasury.hasActiveAdvance &&
    ctx.treasury.totalDebtOwedTinybars > 0n &&
    maxSpendable >= ctx.treasury.totalDebtOwedTinybars
  ) {
    return {
      decisionId,
      action: "REPAY",
      amountTinybars: ctx.treasury.totalDebtOwedTinybars.toString(),
      expectedBenefitTinybars: ctx.treasury.outstandingFeesTinybars.toString(),
      riskClassification: "low",
      justification: `Conservative policy prioritizes clearing ${ctx.treasury.totalDebtOwedTinybars} tinybar active debt.`,
      expiresAt,
      inputRefs: ["treasury.totalDebtOwedTinybars", "treasury.spendableLiquidityTinybars"],
    };
  }

  // 3. Opportunistic auction preference (Nova)
  if (policy.preferAuctionOverBorrow) {
    const bidCheck = evaluateAuctionOption(ctx.treasury, policy, nowUnix, Math.min(policy.maxAuctionDiscountBps, 3_000));
    if (bidCheck.feasible) {
      return {
        decisionId,
        action: "BID",
        amountTinybars: "0",
        discountBps: bidCheck.discountBps,
        targetId: `auction:${ctx.treasury.auction.auctionId}`,
        expectedBenefitTinybars: bidCheck.expectedNetGainTinybars.toString(),
        riskClassification: "moderate",
        justification: `Opportunistic strategy prefers pool auction bid at ${bidCheck.discountBps} bps discount.`,
        expiresAt,
        inputRefs: ["treasury.poolPotTinybars", "treasury.auction"],
      };
    }
  }

  // 4. Evaluate best opportunity
  let bestOpp: FinancialOpportunity | undefined;
  let bestEval: OpportunityEvaluation | undefined;
  for (const opp of ctx.opportunities) {
    const ev = evaluateOpportunity(ctx.treasury, opp, {
      minProfitTinybars: policy.minExpectedProfitTinybars,
      maxCombinedRiskBps: policy.maxCombinedRiskBps,
      maxFeeToRevenueBps: policy.maxFeeToRevenueBps,
      allowSpeculativeDemand: false,
      nowUnix,
    });
    if (ev.eligible && (!bestEval || ev.riskAdjustedExpectedProfitTinybars > bestEval.riskAdjustedExpectedProfitTinybars)) {
      bestOpp = opp;
      bestEval = ev;
    }
  }

  if (bestOpp && bestEval) {
    if (bestEval.requiredAdvanceTinybars > 0n) {
      return {
        decisionId,
        action: "BORROW",
        amountTinybars: bestEval.requiredAdvanceTinybars.toString(),
        targetId: bestOpp.opportunityId,
        expectedBenefitTinybars: bestEval.riskAdjustedExpectedProfitTinybars.toString(),
        riskClassification: "moderate",
        justification: `Shortfall borrow of ${bestEval.requiredAdvanceTinybars} tinybars unlocks net EV +${bestEval.riskAdjustedExpectedProfitTinybars} tinybars.`,
        expiresAt,
        inputRefs: [`opportunity:${bestOpp.opportunityId}`, "treasury.spendableLiquidityTinybars"],
      };
    }
    return {
      decisionId,
      action: "HOLD",
      amountTinybars: "0",
      targetId: bestOpp.opportunityId,
      expectedBenefitTinybars: bestEval.riskAdjustedExpectedProfitTinybars.toString(),
      riskClassification: "low",
      justification: `Treasury funds cover working capital (${bestEval.requiredWorkingCapitalTinybars} tinybars) with no advance needed.`,
      expiresAt,
      inputRefs: [`opportunity:${bestOpp.opportunityId}`, "treasury.spendableLiquidityTinybars"],
    };
  }

  // 5. Repay if holding debt with surplus, or contribute if unpaid obligations remain
  if (ctx.treasury.hasActiveAdvance && maxSpendable > 0n) {
    const repayAmt =
      maxSpendable >= ctx.treasury.totalDebtOwedTinybars ? ctx.treasury.totalDebtOwedTinybars : maxSpendable;
    return {
      decisionId,
      action: "REPAY",
      amountTinybars: repayAmt.toString(),
      expectedBenefitTinybars: "0",
      riskClassification: "low",
      justification: `Allocating surplus ${repayAmt} tinybars toward open advance repayment.`,
      expiresAt,
      inputRefs: ["treasury.totalDebtOwedTinybars", "treasury.spendableLiquidityTinybars"],
    };
  }

  if (ctx.treasury.poolContributionObligationTinybars > 0n && maxSpendable >= ctx.treasury.poolContributionObligationTinybars) {
    return {
      decisionId,
      action: "CONTRIBUTE",
      amountTinybars: ctx.treasury.poolContributionObligationTinybars.toString(),
      expectedBenefitTinybars: "0",
      riskClassification: "low",
      justification: `Settling cumulative pool contribution obligation of ${ctx.treasury.poolContributionObligationTinybars} tinybars.`,
      expiresAt,
      inputRefs: ["treasury.poolContributionObligationTinybars"],
    };
  }

  if (ctx.opportunities.length > 0) {
    const first = ctx.opportunities[0];
    const ev = evaluateOpportunity(ctx.treasury, first, {
      minProfitTinybars: policy.minExpectedProfitTinybars,
      maxCombinedRiskBps: policy.maxCombinedRiskBps,
      maxFeeToRevenueBps: policy.maxFeeToRevenueBps,
      allowSpeculativeDemand: false,
      nowUnix,
    });
    return {
      decisionId,
      action: "REJECT_OPPORTUNITY",
      amountTinybars: "0",
      targetId: first.opportunityId,
      expectedBenefitTinybars: ev.riskAdjustedExpectedProfitTinybars.toString(),
      riskClassification: "unacceptable",
      justification: ev.rejectionReasons[0] ?? "Opportunity fails risk-adjusted policy guardrails.",
      expiresAt,
      inputRefs: [`opportunity:${first.opportunityId}`],
    };
  }

  return {
    decisionId,
    action: "HOLD",
    amountTinybars: "0",
    expectedBenefitTinybars: "0",
    riskClassification: "low",
    justification: "No eligible opportunities or obligations; preserving essential reserve.",
    expiresAt,
    inputRefs: ["treasury.spendableLiquidityTinybars"],
  };
}
