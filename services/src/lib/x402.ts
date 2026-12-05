import { paymentMiddleware } from "@x402/express";
import { x402ResourceServer, HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { config } from "./config.js";

/// @notice Pick the first facilitator that answers /supported, so a single
///         provider outage does not take the services down.
export async function resolveFacilitator(): Promise<string> {
  const candidates = [config.facilitatorUrl, config.facilitatorFallbackUrl].filter(Boolean);
  for (const url of candidates) {
    try {
      const res = await fetch(`${url}/supported`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) return url;
    } catch {
      // try the next candidate
    }
  }
  return config.facilitatorUrl;
}

export async function makePaymentMiddleware(payTo: string, path: string, description: string) {
  const facilitatorUrl = await resolveFacilitator();
  const facilitator = new HTTPFacilitatorClient({ url: facilitatorUrl });
  const server = new x402ResourceServer(facilitator).register("hedera:*", new ExactHederaScheme());

  return paymentMiddleware(
    {
      [`GET ${path}`]: {
        accepts: {
          scheme: "exact",
          network: "hedera:testnet",
          payTo,
          price: { amount: config.priceTinybar, asset: "0.0.0" },
        },
        description,
      },
    },
    server,
  );
}
