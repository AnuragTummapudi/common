import {
  paymentMiddlewareFromHTTPServer,
  x402HTTPResourceServer,
  x402ResourceServer,
} from "@x402/express";
import { AfterSettleAbortError, HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { isValidHederaEntityId } from "@x402/hedera";
import type { RequestHandler } from "express";
import { config, loadKnownBuilderIdentities, loadVerifiedExternalPayers } from "./config.js";
import { DurableStore, defaultStore, type PaymentRecord, type RevenueClassification } from "./store.js";
import { recordLedgerEvent } from "./ledger.js";

export interface FacilitatorStatus {
  url: string;
  reachable: boolean;
}

/** Pick the first facilitator that answers /supported cleanly. */
export async function resolveFacilitator(): Promise<FacilitatorStatus> {
  const candidates = [config.facilitatorUrl, config.facilitatorFallbackUrl].filter(Boolean);
  for (const url of candidates) {
    try {
      const res = await fetch(`${url}/supported`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) return { url, reachable: true };
    } catch {
      // try next candidate
    }
  }
  return { url: config.facilitatorUrl, reachable: false };
}

export interface PaidResourceOptions {
  service: string;
  payTo: string;
  accountId: string;
  privateKey: string;
  path: string;
  description: string;
  priceTinybar?: string;
  store?: DurableStore;
  builderIdentities?: Set<string>;
  verifiedExternalPayers?: Set<string>;
  onSettled?: (record: PaymentRecord) => void | Promise<void>;
}

/**
 * Classify settled payer using conservative 3-tier provenance:
 * - internal_revenue: builder / own-agent wallets
 * - external_verified: explicitly attested/configured independent customers
 * - external_unverified: unknown external wallet (never auto-promoted to verified)
 */
export function classifyPayer(
  payer: string,
  builderIdentities: Set<string>,
  verifiedExternalPayers: Set<string>,
): RevenueClassification {
  const norm = payer.toLowerCase();
  if (builderIdentities.has(norm)) return "internal_revenue";
  if (verifiedExternalPayers.has(norm)) return "external_verified";
  return "external_unverified";
}

/**
 * Persist and reconcile a settled payment without ever double-counting or charging twice.
 * Can be called directly from recovery paths when an x402 tx settled on-chain before
 * post-settlement local persistence completed.
 */
export async function finalizeConfirmedSettlement(
  record: PaymentRecord,
  opts: {
    store?: DurableStore;
    accountId?: string;
    privateKey?: string;
    onSettled?: (record: PaymentRecord) => void | Promise<void>;
  } = {},
): Promise<{ recorded: boolean; record: PaymentRecord }> {
  const store = opts.store ?? defaultStore;
  const now = Date.now();
  await store.recordPendingSettlement({
    paymentId: record.paymentId,
    service: record.service,
    network: record.network,
    amountTinybars: record.amountTinybars,
    payer: record.payer,
    payTo: record.payTo,
    transaction: record.transaction,
    classification: record.classification,
    status: "pending_reconciliation",
    createdAt: now,
    updatedAt: now,
  });

  const { recorded, record: storedRecord } = await store.recordConfirmedPayment(record);
  await recordLedgerEvent(
    opts.accountId || undefined,
    opts.privateKey || undefined,
    {
      eventId: `x402:${record.paymentId}`,
      relatedOperationId: record.paymentId,
      classification: record.classification,
      agent: record.service,
      amountTinybars: BigInt(record.amountTinybars),
      tx: record.transaction,
      counterparty: record.payer,
      memo: `x402:${record.service}`,
    },
    { store },
  );
  if (recorded) {
    await opts.onSettled?.(storedRecord);
  }
  await store.markSettlementReconciled(record.paymentId);
  return { recorded, record: storedRecord };
}

/** Reconcile any interrupted settlements saved prior to crash/abort without re-charging payer. */
export async function reconcilePendingSettlements(
  opts: {
    store?: DurableStore;
    serviceFilter?: string;
    accountId?: string;
    privateKey?: string;
    onSettled?: (record: PaymentRecord) => void | Promise<void>;
  } = {},
): Promise<number> {
  const store = opts.store ?? defaultStore;
  const pending = store
    .getPendingSettlements()
    .filter((s) => !opts.serviceFilter || s.service === opts.serviceFilter);
  let reconciled = 0;
  for (const s of pending) {
    await finalizeConfirmedSettlement(
      {
        paymentId: s.paymentId,
        service: s.service,
        network: s.network,
        asset: "0.0.0",
        amountTinybars: s.amountTinybars,
        payer: s.payer,
        payTo: s.payTo,
        transaction: s.transaction,
        classification: s.classification,
        status: "settled",
        settledAt: s.createdAt,
      },
      opts,
    );
    reconciled += 1;
  }
  return reconciled;
}

/**
 * Build an @x402/express middleware backed by x402ResourceServer + onAfterSettle hook.
 * Confirmed revenue and HCS ledger records are written ONLY after verified settlement
 * (result.success === true and non-empty transaction), never merely on HTTP handler invocation.
 */
export async function makePaymentMiddleware(
  payToOrOpts: string | PaidResourceOptions,
  legacyPath?: string,
  legacyDescription?: string,
): Promise<RequestHandler> {
  const opts: PaidResourceOptions =
    typeof payToOrOpts === "string"
      ? {
          service: "service",
          payTo: payToOrOpts,
          accountId: payToOrOpts,
          privateKey: "",
          path: legacyPath ?? "/",
          description: legacyDescription ?? "Paid x402 resource",
        }
      : payToOrOpts;

  if (!isValidHederaEntityId(opts.payTo)) {
    throw new Error(`Invalid Hedera payTo account ID for x402: ${opts.payTo}`);
  }
  const priceTinybar = opts.priceTinybar ?? config.priceTinybar;
  if (!/^\d+$/.test(priceTinybar) || BigInt(priceTinybar) <= 0n) {
    throw new Error(`Invalid tinybar price for x402: ${priceTinybar}`);
  }

  const network = `hedera:${config.network}` as `hedera:${string}`;
  const facilitatorStatus = await resolveFacilitator();
  const facilitator = new HTTPFacilitatorClient({ url: facilitatorStatus.url });
  const store = opts.store ?? defaultStore;
  const builderIdentities = opts.builderIdentities ?? loadKnownBuilderIdentities();
  const verifiedExternalPayers = opts.verifiedExternalPayers ?? loadVerifiedExternalPayers();

  const server = new x402ResourceServer(facilitator).register("hedera:*", new ExactHederaScheme());

  server.onAfterSettle(async (ctx) => {
    if (ctx.phase !== "after-handler") return;
    if (!ctx.result.success || !ctx.result.transaction) return;

    if (ctx.requirements.payTo !== opts.payTo || ctx.requirements.network !== network || ctx.requirements.asset !== "0.0.0") {
      throw new AfterSettleAbortError("Settlement requirements mismatch");
    }

    const settledAmount = ctx.result.amount ?? ctx.requirements.amount;
    if (!/^\d+$/.test(settledAmount) || BigInt(settledAmount) <= 0n) {
      throw new AfterSettleAbortError(`Invalid settled tinybar amount: ${settledAmount}`);
    }

    const payer = ctx.result.payer ?? "unknown";
    const classification = classifyPayer(payer, builderIdentities, verifiedExternalPayers);
    const paymentId = `${ctx.result.network}:${ctx.result.transaction}`;

    const record: PaymentRecord = {
      paymentId,
      service: opts.service,
      network: ctx.result.network,
      asset: "0.0.0",
      amountTinybars: settledAmount,
      payer,
      payTo: opts.payTo,
      transaction: ctx.result.transaction,
      classification,
      status: "settled",
      settledAt: Date.now(),
    };

    try {
      await finalizeConfirmedSettlement(record, {
        store,
        accountId: opts.accountId,
        privateKey: opts.privateKey,
        onSettled: opts.onSettled,
      });
    } catch (err) {
      try {
        await store.recordPendingSettlement({
          paymentId,
          service: opts.service,
          network: ctx.result.network,
          amountTinybars: settledAmount,
          payer,
          payTo: opts.payTo,
          transaction: ctx.result.transaction,
          classification,
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
          createdAt: record.settledAt,
          updatedAt: Date.now(),
        });
      } catch {
        // best-effort recovery journal before surfacing AfterSettleAbortError
      }
      throw new AfterSettleAbortError(err instanceof Error ? err.message : String(err));
    }
  });

  const httpServer = new x402HTTPResourceServer(server, {
    [`GET ${opts.path}`]: {
      accepts: {
        scheme: "exact",
        network,
        payTo: opts.payTo,
        price: { amount: priceTinybar, asset: "0.0.0" },
      },
      description: opts.description,
    },
  });

  return paymentMiddlewareFromHTTPServer(httpServer);
}
