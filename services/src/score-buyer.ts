import { wrapFetchWithPayment } from "@x402/fetch";
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { verifyTypedData } from "viem";
import { config, loadScoreAgent, type AgentConfig } from "./lib/config.js";
import type { BuyerConfig } from "./buyer.js";
import { scoreDomain, scoreTypes, DEFAULT_SCORE_TTL_SECONDS } from "./lib/score.js";

export interface ScorePurchase {
  report: Record<string, unknown>;
  verified: boolean;
  fresh: boolean;
  ageSeconds: number;
  transaction: string | undefined;
}

export async function buyScore(
  buyer: BuyerConfig,
  address: `0x${string}`,
  maxAgeSeconds = DEFAULT_SCORE_TTL_SECONDS,
): Promise<ScorePurchase> {
  const signer = createClientHederaSigner(
    buyer.accountId,
    PrivateKey.fromStringECDSA(buyer.privateKey),
    { network: "hedera:testnet" },
  );
  const client = new x402Client()
    .register("hedera:*", new ExactHederaScheme(signer))
    .setSpendControls({
      allowedAssets: [
        { network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: config.priceTinybar },
      ],
    });
  const fetchWithPayment = wrapFetchWithPayment(fetch, client);
  const httpClient = new x402HTTPClient(client);

  const port = loadScoreAgent().port;
  const base = process.env.SCORE_URL || `http://localhost:${port}`;
  const res = await fetchWithPayment(`${base}/score?address=${address}`);
  if (!res.ok) throw new Error(`score API returned ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as Record<string, unknown>;
  const settlement = httpClient.getPaymentSettleResponse((name) => res.headers.get(name));

  const issuersRes = await fetch(`${base}/issuers`);
  const issuers = issuersRes.ok
    ? ((await issuersRes.json()) as { issuers?: string[] }).issuers ?? []
    : [];
  const issuerAllowed = issuers.some(
    (issuer) => issuer.toLowerCase() === String(data.issuer).toLowerCase(),
  );

  const updatedAtNum = Number(data.updatedAt);
  const nowSec = Math.floor(Date.now() / 1000);
  const ageSeconds = Number.isFinite(updatedAtNum) ? nowSec - updatedAtNum : Number.POSITIVE_INFINITY;
  const fresh = ageSeconds >= -60 && ageSeconds <= maxAgeSeconds;

  const signatureValid =
    issuerAllowed &&
    (await verifyTypedData({
    address: data.issuer as `0x${string}`,
    domain: scoreDomain(),
    types: scoreTypes,
    primaryType: "Score",
    message: {
      agent: data.agent as `0x${string}`,
      score: BigInt(data.score as string),
      limit: BigInt(data.limit as string),
      feeBps: BigInt(data.feeBps as string),
      updatedAt: BigInt(data.updatedAt as string),
    },
    signature: data.signature as `0x${string}`,
  }));

  return { report: data, verified: signatureValid && fresh, fresh, ageSeconds, transaction: settlement?.transaction };
}

export function scoreAgentAsBuyer(): BuyerConfig {
  const agent = loadScoreAgent();
  return { accountId: agent.accountId, privateKey: agent.privateKey };
}

export type { AgentConfig };
