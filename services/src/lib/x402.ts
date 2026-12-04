import { paymentMiddleware } from "@x402/express";
import { x402ResourceServer, HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { config } from "./config.js";

export function makePaymentMiddleware(payTo: string, path: string, description: string) {
  const facilitator = new HTTPFacilitatorClient({ url: config.facilitatorUrl });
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
