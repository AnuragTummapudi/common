import { assessCreditworthiness, type CreditAssessment } from "./credit-policy.js";
import type { TreasurySnapshot } from "./treasury.js";
import { calculateBps } from "./units.js";

export type CustomerTrustLevel =
  | "verified_external_commitment"
  | "unverified_external_demand"
  | "internal_fixture";

export type PaymentCommitmentType = "confirmed_escrow" | "x402_committed" | "speculative_demand";

export interface OpportunityInputSpec {
  name: string;
  provider: string;
  endpoint?: string;
  priceTinybars: bigint;
  priceConfidence: "confirmed" | "estimated";
}

export interface FinancialOpportunity {
  opportunityId: string;
  customer: string;
  customerTrust: CustomerTrustLevel;
  paymentCommitment: PaymentCommitmentType;
  serviceRequired: string;
  expectedPaymentTinybars: bigint;
  inputs: OpportunityInputSpec[];
  expectedTxOverheadTinybars: bigint;
  deadlineUnix: number;
  paymentTerms: "x402_immediate" | "net_settlement";
  deliveryRiskBps: number; // 0..10_000
  collectionRiskBps: number; // 0..10_000
  externalSummary?: string; // untrusted demand description (never trusted for policy/limits)
}

export interface OpportunityEvaluation {
  opportunityId: string;
  isExpired: boolean;
  isSpeculative: boolean;
  availableOperatingCapitalTinybars: bigint;
  requiredWorkingCapitalTinybars: bigint;
  requiredAdvanceTinybars: bigint; // strict shortfall only, not max borrowing limit
  expectedFinancingCostTinybars: bigint;
  expectedGrossProfitTinybars: bigint;
  riskAdjustedExpectedRevenueTinybars: bigint;
  riskAdjustedExpectedProfitTinybars: bigint;
  maxAffordableDownsideTinybars: bigint;
  creditAssessment: CreditAssessment;
  eligible: boolean;
  rejectionReasons: string[];
}

export interface OpportunityPolicyBounds {
  minProfitTinybars?: bigint;
  maxCombinedRiskBps?: number;
  maxFeeToRevenueBps?: number;
  allowSpeculativeDemand?: boolean;
  nowUnix?: number;
}

/**
 * Deterministic financial evaluation of an external or internal service opportunity.
 * Computes exact working-capital shortage, financing fees, risk-adjusted expected profit,
 * and borrowing feasibility using bigint tinybar arithmetic only.
 */
export function evaluateOpportunity(
  treasury: TreasurySnapshot,
  opportunity: FinancialOpportunity,
  bounds: OpportunityPolicyBounds = {},
): OpportunityEvaluation {
  const nowUnix = bounds.nowUnix ?? Math.floor(Date.now() / 1000);
  const minProfitTinybars = bounds.minProfitTinybars ?? 1n;
  const maxCombinedRiskBps = bounds.maxCombinedRiskBps ?? 3_500;
  const maxFeeToRevenueBps = bounds.maxFeeToRevenueBps ?? 2_000;
  const allowSpeculativeDemand = bounds.allowSpeculativeDemand ?? false;

  const rejectionReasons: string[] = [];

  if (!opportunity.customer || opportunity.customer.trim().length < 2) {
    rejectionReasons.push("Invalid or missing customer identifier.");
  }
  if (opportunity.inputs.length === 0) {
    rejectionReasons.push("Missing operating input specification.");
  }
  for (const inp of opportunity.inputs) {
    if (inp.priceTinybars < 0n) {
      rejectionReasons.push(`Negative price on input ${inp.name}.`);
    }
  }
  if (opportunity.expectedPaymentTinybars <= 0n) {
    rejectionReasons.push("Expected customer payment must be positive.");
  }

  const isExpired = opportunity.deadlineUnix <= nowUnix;
  if (isExpired) {
    rejectionReasons.push(`Opportunity expired at ${opportunity.deadlineUnix} (now=${nowUnix}).`);
  }

  const isSpeculative = opportunity.paymentCommitment === "speculative_demand";
  if (isSpeculative && !allowSpeculativeDemand) {
    rejectionReasons.push("Speculative demand cannot justify committed borrowing.");
  }

  const totalInputCost = opportunity.inputs.reduce((sum, i) => sum + i.priceTinybars, 0n);
  const requiredWorkingCapitalTinybars = totalInputCost + opportunity.expectedTxOverheadTinybars;
  const availableOperatingCapitalTinybars = treasury.spendableLiquidityTinybars;

  // Borrow strictly the capital shortage, never the maximum limit unnecessarily
  const requiredAdvanceTinybars =
    requiredWorkingCapitalTinybars > availableOperatingCapitalTinybars
      ? requiredWorkingCapitalTinybars - availableOperatingCapitalTinybars
      : 0n;

  const expectedFinancingCostTinybars =
    requiredAdvanceTinybars > 0n
      ? (requiredAdvanceTinybars * BigInt(Math.max(0, treasury.advanceFeeBps))) / 10_000n
      : 0n;

  const expectedGrossProfitTinybars =
    opportunity.expectedPaymentTinybars - requiredWorkingCapitalTinybars - expectedFinancingCostTinybars;

  // Risk-adjusted revenue = E[payment] * (1 - deliveryRisk) * (1 - collectionRisk) * commitmentHaircut
  const deliverySuccessBps = Math.max(0, 10_000 - Math.min(10_000, Math.max(0, opportunity.deliveryRiskBps)));
  const collectionSuccessBps = Math.max(0, 10_000 - Math.min(10_000, Math.max(0, opportunity.collectionRiskBps)));
  const commitmentMultiplierBps =
    opportunity.paymentCommitment === "confirmed_escrow"
      ? 10_000
      : opportunity.paymentCommitment === "x402_committed"
        ? 9_500
        : 5_000;

  const afterDelivery = calculateBps(opportunity.expectedPaymentTinybars, deliverySuccessBps);
  const afterCollection = calculateBps(afterDelivery, collectionSuccessBps);
  const riskAdjustedExpectedRevenueTinybars = calculateBps(afterCollection, commitmentMultiplierBps);
  const riskAdjustedExpectedProfitTinybars =
    riskAdjustedExpectedRevenueTinybars - requiredWorkingCapitalTinybars - expectedFinancingCostTinybars;

  const combinedRiskBps = Math.min(
    10_000,
    Math.max(0, opportunity.deliveryRiskBps) + Math.max(0, opportunity.collectionRiskBps),
  );

  const creditAssessment = assessCreditworthiness(treasury, requiredAdvanceTinybars);

  const maxAffordableDownsideTinybars =
    treasury.spendableLiquidityTinybars + creditAssessment.offchainRecommendedLimitTinybars;

  if (combinedRiskBps > maxCombinedRiskBps) {
    rejectionReasons.push(`Combined delivery+collection risk (${combinedRiskBps} bps) exceeds policy max (${maxCombinedRiskBps} bps).`);
  }

  if (riskAdjustedExpectedProfitTinybars < minProfitTinybars) {
    rejectionReasons.push(
      `Risk-adjusted expected profit (${riskAdjustedExpectedProfitTinybars} tinybars) below minimum threshold (${minProfitTinybars}).`,
    );
  }

  if (requiredAdvanceTinybars > 0n) {
    const feeToGrossProfitOk =
      opportunity.expectedPaymentTinybars > 0n
        ? Number((expectedFinancingCostTinybars * 10_000n) / opportunity.expectedPaymentTinybars) <= maxFeeToRevenueBps
        : false;
    if (!feeToGrossProfitOk) {
      rejectionReasons.push(`Financing cost (${expectedFinancingCostTinybars} tinybars) exceeds max ratio (${maxFeeToRevenueBps} bps of revenue).`);
    }
    if (treasury.delinquent) {
      rejectionReasons.push("Agent is delinquent and barred from borrowing.");
    }
    if (treasury.hasActiveAdvance) {
      rejectionReasons.push("Agent already has an open advance on-chain.");
    }
    if (requiredAdvanceTinybars > treasury.onchainMaxAdvanceTinybars) {
      rejectionReasons.push(
        `Required advance (${requiredAdvanceTinybars}) exceeds on-chain credit limit (${treasury.onchainMaxAdvanceTinybars}).`,
      );
    }
    if (requiredAdvanceTinybars > creditAssessment.offchainRecommendedLimitTinybars) {
      rejectionReasons.push(
        `Required advance (${requiredAdvanceTinybars}) exceeds off-chain recommended limit (${creditAssessment.offchainRecommendedLimitTinybars}).`,
      );
    }
    if (requiredAdvanceTinybars > treasury.poolLendableLiquidityTinybars) {
      rejectionReasons.push(
        `Required advance (${requiredAdvanceTinybars}) exceeds lendable pool liquidity (${treasury.poolLendableLiquidityTinybars}).`,
      );
    }
  }

  return {
    opportunityId: opportunity.opportunityId,
    isExpired,
    isSpeculative,
    availableOperatingCapitalTinybars,
    requiredWorkingCapitalTinybars,
    requiredAdvanceTinybars,
    expectedFinancingCostTinybars,
    expectedGrossProfitTinybars,
    riskAdjustedExpectedRevenueTinybars,
    riskAdjustedExpectedProfitTinybars,
    maxAffordableDownsideTinybars,
    creditAssessment,
    eligible: rejectionReasons.length === 0,
    rejectionReasons,
  };
}
