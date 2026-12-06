import {
  paymentMiddlewareFromHTTPServer,
  x402HTTPResourceServer,
  x402ResourceServer,
} from "@x402/express";
import { AfterSettleAbortError, HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { isValidHederaEntityId } from "@x402/hedera";
import type { RequestHandler } from "express";
import { config, loadKnownBuilderIdentities } from "./config.js";
import { DurableStore, defaultStore, type PaymentRecord } from "./store.js";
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
  onSettled?: (record: PaymentRecord) => void | Promise<void>;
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
    const isInternal = builderIdentities.has(payer.toLowerCase());
    const classification = isInternal ? "internal_revenue" : "external_revenue";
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
      const { recorded } = await store.recordConfirmedPayment(record);
      if (recorded) {
        await recordLedgerEvent(
          opts.accountId || undefined,
          opts.privateKey || undefined,
          {
            eventId: `x402:${paymentId}`,
            relatedOperationId: paymentId,
            classification,
            agent: opts.service,
            amountTinybars: BigInt(settledAmount),
            tx: ctx.result.transaction,
            counterparty: payer,
            memo: `x402:${opts.path}`,
          },
          { store },
        );
        await opts.onSettled?.(record);
      }
    } catch (err) {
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
