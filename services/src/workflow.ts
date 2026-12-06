import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { config, loadAgent, type AgentConfig } from "./lib/config.js";
import { hashscanTx } from "./lib/hedera.js";
import { flushLedgerOutbox, recordLedgerEvent } from "./lib/ledger.js";
import { requestAdvance, contribute, repayAdvance } from "./lib/pool.js";
import { DurableStore, defaultStore, type RevenueAllocationRecord } from "./lib/store.js";
import { loadTreasurySnapshot, type TreasuryDeps, type TreasurySnapshot } from "./lib/treasury.js";
import type { FinancialOpportunity } from "./lib/opportunity.js";
import {
  executeRevenueAllocation,
} from "./lib/credit-policy.js";
import {
  proposeAndValidateFinancialDecision,
  type DecisionOutcome,
  type ModelAdapter,
} from "./lib/ai-decision.js";
import { finalizeConfirmedSettlement } from "./lib/x402.js";

export interface InputPurchaseResult {
  provider: string;
  costTinybars: bigint;
  tx?: string;
  mode: "x402_external" | "internal_fixture";
  payload: Record<string, unknown>;
}

export interface CustomerSettlementResult {
  paymentId: string;
  transaction: string;
  amountTinybars: bigint;
  payer: string;
  classification: "external_verified" | "external_unverified" | "internal_revenue";
}

export interface AutonomousWorkflowDeps {
  store?: DurableStore;
  treasuryDeps?: TreasuryDeps;
  adapter?: ModelAdapter | null;
  nowUnix?: number;
  contributionBps?: number;
  maxRepayShareBps?: number;
  purchaseInput?: (
    agent: AgentConfig,
    opportunity: FinancialOpportunity,
  ) => Promise<InputPurchaseResult>;
  borrowAdvance?: (
    agent: AgentConfig,
    amountTinybars: bigint,
    opId: string,
  ) => Promise<{ status: string; hash?: string }>;
  executeWork?: (
    agent: AgentConfig,
    opportunity: FinancialOpportunity,
    inputResult: InputPurchaseResult,
  ) => Promise<Record<string, unknown>>;
  settleCustomerPayment?: (
    agent: AgentConfig,
    opportunity: FinancialOpportunity,
    workOutput: Record<string, unknown>,
  ) => Promise<CustomerSettlementResult>;
  submitRepay?: (
    agent: AgentConfig,
    amountTinybars: bigint,
    opId: string,
  ) => Promise<{ hash?: string; status: string }>;
  submitContribute?: (
    agent: AgentConfig,
    amountTinybars: bigint,
    opId: string,
  ) => Promise<{ hash?: string; status: string }>;
  recordLedger?: typeof recordLedgerEvent;
  flushOutbox?: typeof flushLedgerOutbox;
}

export interface WorkflowRunResult {
  opportunityId: string;
  agent: string;
  status: "executed" | "rejected" | "duplicate_skipped" | "held" | "failed";
  initialTreasury: TreasurySnapshot;
  decision: DecisionOutcome;
  borrowTx?: string;
  borrowAmountTinybars: bigint;
  inputPurchase?: InputPurchaseResult;
  customerSettlement?: CustomerSettlementResult;
  allocation?: RevenueAllocationRecord;
  finalTreasury?: TreasurySnapshot;
  explorerRefs: string[];
  reason?: string;
}

/**
 * Execute one complete end-to-end Common 2.0 economic loop:
 * Treasury -> Opportunity -> AI Proposal -> Deterministic Guardrails ->
 * Bounded Advance (if shortfall) -> Operating Input Purchase -> Work Execution ->
 * Confirmed Settlement -> Automated Repayment & Contribution -> HCS Audit.
 */
export async function runAutonomousWorkflow(
  agent: AgentConfig,
  opportunity: FinancialOpportunity,
  deps: AutonomousWorkflowDeps = {},
): Promise<WorkflowRunResult> {
  const store = deps.store ?? defaultStore;
  const nowUnix = deps.nowUnix ?? Math.floor(Date.now() / 1000);
  const ledgerFn = deps.recordLedger ?? recordLedgerEvent;
  const explorerRefs: string[] = [];

  // Prevent duplicate execution of the same opportunityId
  const priorExecuted = store
    .getDecisions(agent.name)
    .find((d) => d.opportunityId === opportunity.opportunityId && d.executionStatus === "executed");
  const initialTreasury = await loadTreasurySnapshot(agent, { store, ...deps.treasuryDeps });

  if (priorExecuted) {
    const fallbackOutcome = await proposeAndValidateFinancialDecision(
      { treasury: initialTreasury, opportunities: [], nowUnix },
      { store, adapter: null, accountId: agent.accountId, privateKey: agent.privateKey, recordLedger: ledgerFn },
    );
    return {
      opportunityId: opportunity.opportunityId,
      agent: agent.name,
      status: "duplicate_skipped",
      initialTreasury,
      decision: fallbackOutcome,
      borrowAmountTinybars: 0n,
      explorerRefs,
      reason: `Opportunity ${opportunity.opportunityId} was already executed cleanly (decision ${priorExecuted.decisionId}).`,
    };
  }

  // Step 4-5: AI Financial Proposal + Deterministic Financial Policy Guardrails
  const decision = await proposeAndValidateFinancialDecision(
    {
      treasury: initialTreasury,
      opportunities: [opportunity],
      nowUnix,
    },
    {
      adapter: deps.adapter,
      store,
      accountId: agent.accountId,
      privateKey: agent.privateKey,
      recordLedger: ledgerFn,
    },
  );

  // Stop safely if rejected or held without executing this opportunity
  if (!decision.enforcement.approved || decision.enforcement.finalAction === "REJECT_OPPORTUNITY") {
    return {
      opportunityId: opportunity.opportunityId,
      agent: agent.name,
      status: "rejected",
      initialTreasury,
      decision,
      borrowAmountTinybars: 0n,
      explorerRefs,
      reason:
        decision.enforcement.rejectionReasons.join("; ") ||
        decision.proposal.justification,
    };
  }

  // Only BORROW (shortfall funded) or HOLD (treasury self-funded for opportunity target) execute opportunity work
  const isSelfFundedOpportunity =
    decision.enforcement.finalAction === "HOLD" &&
    decision.enforcement.targetId === opportunity.opportunityId &&
    decision.enforcement.opportunityEvaluation?.eligible === true;

  if (decision.enforcement.finalAction !== "BORROW" && !isSelfFundedOpportunity) {
    return {
      opportunityId: opportunity.opportunityId,
      agent: agent.name,
      status: "held",
      initialTreasury,
      decision,
      borrowAmountTinybars: 0n,
      explorerRefs,
      reason: `Decision selected non-opportunity action ${decision.enforcement.finalAction}`,
    };
  }

  let borrowTx: string | undefined;
  let borrowAmountTinybars = 0n;

  // Step 6: Bounded Working Capital Advance (shortfall only)
  if (decision.enforcement.finalAction === "BORROW" && decision.enforcement.amountTinybars > 0n) {
    borrowAmountTinybars = decision.enforcement.amountTinybars;
    const borrowOpId = `workflow:borrow:${agent.name}:${opportunity.opportunityId}`;
    const borrowFn =
      deps.borrowAdvance ??
      ((ag, amt, id) => requestAdvance(ag.privateKey, amt, 3600, id, ag.name));
    const borrowRes = await borrowFn(agent, borrowAmountTinybars, borrowOpId);
    if ((borrowRes.status !== "confirmed" && borrowRes.status !== "reconciled") || !borrowRes.hash) {
      await store.recordDecision({
        ...decision.persisted,
        executionStatus: "failed",
        rejectionReasons: [...decision.persisted.rejectionReasons, `Borrow failed (${borrowRes.status})`],
      });
      return {
        opportunityId: opportunity.opportunityId,
        agent: agent.name,
        status: "failed",
        initialTreasury,
        decision,
        borrowAmountTinybars: 0n,
        explorerRefs,
        reason: `Borrow transaction failed with status=${borrowRes.status}`,
      };
    }
    borrowTx = borrowRes.hash;
    explorerRefs.push(hashscanTx(borrowTx));
    await ledgerFn(
      agent.accountId,
      agent.privateKey,
      {
        eventId: `workflow:borrow:${borrowOpId}:${borrowTx}`,
        relatedOperationId: borrowOpId,
        classification: "loan_principal_received",
        agent: agent.name,
        amountTinybars: borrowAmountTinybars,
        tx: borrowTx,
        memo: `Working capital advance for ${opportunity.opportunityId}`,
      },
      { store },
    );
  }

  // Step 7: Purchase operating input
  const inputCost = opportunity.inputs.reduce((sum, i) => sum + i.priceTinybars, 0n);
  const inputPurchase: InputPurchaseResult = deps.purchaseInput
    ? await deps.purchaseInput(agent, opportunity)
    : {
        provider: opportunity.inputs[0]?.provider ?? "internal-fixture",
        costTinybars: inputCost,
        mode: "internal_fixture",
        payload: { note: "Configured internal fixture input (non-independent commerce)" },
      };

  await store.recordConfirmedExpense(agent.name, inputPurchase.costTinybars);
  await ledgerFn(
    agent.accountId,
    agent.privateKey,
    {
      eventId: `workflow:expense:${agent.name}:${opportunity.opportunityId}:${inputPurchase.tx ?? "local"}`,
      relatedOperationId: opportunity.opportunityId,
      classification: "operating_expense",
      agent: agent.name,
      amountTinybars: inputPurchase.costTinybars,
      tx: inputPurchase.tx,
      counterparty: inputPurchase.provider,
      memo: `Operating input (${inputPurchase.mode}) for ${opportunity.opportunityId}`,
    },
    { store },
  );
  if (inputPurchase.tx && inputPurchase.tx.startsWith("0x")) {
    explorerRefs.push(hashscanTx(inputPurchase.tx));
  }

  // Step 8-9: Execute work & deliver result
  const workOutput = deps.executeWork
    ? await deps.executeWork(agent, opportunity, inputPurchase)
    : {
        opportunityId: opportunity.opportunityId,
        deliveredBy: agent.name,
        service: opportunity.serviceRequired,
        inputEvidence: inputPurchase.payload,
        completedAt: nowUnix,
      };

  // Step 10: Reconcile confirmed customer settlement (3-tier provenance preserved)
  const customerSettlement: CustomerSettlementResult = deps.settleCustomerPayment
    ? await deps.settleCustomerPayment(agent, opportunity, workOutput)
    : {
        paymentId: `hedera:${config.network}:internal-${opportunity.opportunityId}-${nowUnix}`,
        transaction: `internal-${opportunity.opportunityId}-${nowUnix}`,
        amountTinybars: opportunity.expectedPaymentTinybars,
        payer: opportunity.customer,
        classification:
          opportunity.customerTrust === "verified_external_commitment"
            ? "external_verified"
            : opportunity.customerTrust === "internal_fixture"
              ? "internal_revenue"
              : "external_unverified",
      };

  await finalizeConfirmedSettlement(
    {
      paymentId: customerSettlement.paymentId,
      service: agent.name,
      network: `hedera:${config.network}`,
      asset: "0.0.0",
      amountTinybars: customerSettlement.amountTinybars.toString(),
      payer: customerSettlement.payer,
      payTo: agent.accountId,
      transaction: customerSettlement.transaction,
      classification: customerSettlement.classification,
      status: "settled",
      settledAt: Date.now(),
    },
    {
      store,
      accountId: agent.accountId,
      privateKey: agent.privateKey,
    },
  );

  // Step 11-12: Automated idempotent repayment & contribution allocation
  const postSettlementTreasury = await loadTreasurySnapshot(agent, {
    store,
    ...deps.treasuryDeps,
    getWalletBalanceTinybars: deps.treasuryDeps?.getWalletBalanceTinybars
      ? async (addr) => {
          const baseBal = await deps.treasuryDeps!.getWalletBalanceTinybars!(addr);
          return baseBal + borrowAmountTinybars + customerSettlement.amountTinybars - inputPurchase.costTinybars;
        }
      : undefined,
  });

  const allocation = await executeRevenueAllocation(
    agent,
    postSettlementTreasury,
    customerSettlement.paymentId,
    customerSettlement.amountTinybars,
    deps.contributionBps ?? config.contributionBps,
    deps.maxRepayShareBps ?? 5_000,
    {
      store,
      submitRepay: deps.submitRepay ?? ((ag, amt, id) => repayAdvance(ag.privateKey, amt, id, ag.name)),
      submitContribute: deps.submitContribute ?? ((ag, amt, id) => contribute(ag.privateKey, amt, id, ag.name)),
      recordLedger: ledgerFn,
    },
  );

  if (allocation.repayTx) explorerRefs.push(hashscanTx(allocation.repayTx));
  if (allocation.contributeTx) explorerRefs.push(hashscanTx(allocation.contributeTx));

  await store.recordDecision({
    ...decision.persisted,
    executionStatus: "executed",
    txHash: borrowTx ?? allocation.repayTx ?? allocation.contributeTx,
  });

  if (deps.flushOutbox) {
    await deps.flushOutbox(agent.accountId, agent.privateKey, agent.name, { store });
  } else if (config.hcsTopicId) {
    await flushLedgerOutbox(agent.accountId, agent.privateKey, agent.name, { store }).catch(() => 0);
  }

  const finalTreasury = await loadTreasurySnapshot(agent, {
    store,
    ...deps.treasuryDeps,
  });

  return {
    opportunityId: opportunity.opportunityId,
    agent: agent.name,
    status: "executed",
    initialTreasury,
    decision,
    borrowTx,
    borrowAmountTinybars,
    inputPurchase,
    customerSettlement,
    allocation,
    finalTreasury,
    explorerRefs,
  };
}

async function runCli() {
  const agentName = (process.argv[2] || "echo") as "atlas" | "echo" | "nova";
  const agent = loadAgent(agentName);
  const nowUnix = Math.floor(Date.now() / 1000);
  const opportunity: FinancialOpportunity = {
    opportunityId: `opp-${agent.name}-${nowUnix}`,
    customer: process.env.EXTERNAL_BUYER_ACCOUNT_ID || "0.0.external-counterparty",
    customerTrust: process.env.EXTERNAL_BUYER_ACCOUNT_ID ? "verified_external_commitment" : "unverified_external_demand",
    paymentCommitment: "x402_committed",
    serviceRequired: `counterparty-underwriting:${agent.description}`,
    expectedPaymentTinybars: 500_000n,
    inputs: [
      {
        name: "live-pool-risk-band",
        provider: "nova",
        priceTinybars: 100_000n,
        priceConfidence: "confirmed",
      },
    ],
    expectedTxOverheadTinybars: 50_000n,
    deadlineUnix: nowUnix + 1800,
    paymentTerms: "x402_immediate",
    deliveryRiskBps: 500,
    collectionRiskBps: 500,
  };

  const result = await runAutonomousWorkflow(agent, opportunity);
  console.log(JSON.stringify({
    status: result.status,
    decisionSource: result.decision.decisionSource,
    proposedAction: result.decision.proposal.action,
    finalAction: result.decision.enforcement.finalAction,
    borrowAmountTinybars: result.borrowAmountTinybars.toString(),
    allocation: result.allocation,
    explorerRefs: result.explorerRefs,
    reason: result.reason,
  }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
