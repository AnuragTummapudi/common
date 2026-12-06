# Common Credit Bureau — External Participant Onboarding Kit

Purchase a cryptographically signed counterparty credit report from Common over Hedera x402 using your **own** wallet. You never need to share a private key.

---

## Service Specification

- **Public endpoint:** `GET ${SCORE_URL}/score?address=<0xAgentEvmAddress>` (local dev: `http://localhost:4024/score?address=0x...`)
- **Discovery / health endpoints (free):**
  - `GET /health`
  - `GET /ready`
  - `GET /issuers` (returns authoritative EIP-712 signer address)
- **Price:** `100000` tinybars (`0.001 HBAR`)
- **Network:** `hedera:testnet`
- **Asset:** `0.0.0` (native HBAR)
- **Payment scheme:** `exact` via `@x402/hedera`

---

## Minimal TypeScript Buyer Example (Run Locally With Your Own Wallet)

```bash
npm install @x402/fetch @x402/core @x402/hedera viem
```

```ts
import { wrapFetchWithPayment } from "@x402/fetch";
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { verifyTypedData } from "viem";

const SCORE_URL = "https://your-score-endpoint.example.com"; // replace with active public URL
const TARGET_AGENT = "0xYourTargetAgentEvmAddress";
const POOL_ADDRESS = "0xDeployedCommonPoolAddress";

const signer = createClientHederaSigner(
  process.env.YOUR_HEDERA_ACCOUNT_ID!, // e.g. 0.0.123456
  PrivateKey.fromStringECDSA(process.env.YOUR_HEDERA_ECDSA_KEY!), // local only, never share
  { network: "hedera:testnet" },
);

const client = new x402Client()
  .register("hedera:*", new ExactHederaScheme(signer))
  .setSpendControls({
    allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: "100000" }],
  });

const paidFetch = wrapFetchWithPayment(fetch, client);
const httpClient = new x402HTTPClient(client);

const res = await paidFetch(`${SCORE_URL}/score?address=${TARGET_AGENT}`);
if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
const report = await res.json();
const settlement = httpClient.getPaymentSettleResponse((h) => res.headers.get(h));

// Independently verify EIP-712 signature AND enforce freshness on signed `updatedAt`
const nowSec = Math.floor(Date.now() / 1000);
const ageSec = nowSec - Number(report.updatedAt);
if (ageSec > 300) throw new Error(`Stale report: ${ageSec}s old`);

const validSig = await verifyTypedData({
  address: report.issuer,
  domain: { name: "CommonScore", version: "1", chainId: 296, verifyingContract: POOL_ADDRESS },
  types: {
    Score: [
      { name: "agent", type: "address" },
      { name: "score", type: "uint256" },
      { name: "limit", type: "uint256" },
      { name: "feeBps", type: "uint256" },
      { name: "updatedAt", type: "uint256" },
    ],
  },
  primaryType: "Score",
  message: {
    agent: report.agent,
    score: BigInt(report.score),
    limit: BigInt(report.limit),
    feeBps: BigInt(report.feeBps),
    updatedAt: BigInt(report.updatedAt),
  },
  signature: report.signature,
});

console.log({ validSig, settlementTx: settlement?.transaction, score: report.score });
```

---

## Response Trust Boundary

- **Cryptographically signed (`CommonScore/1`):** `agent`, `score`, `limit`, `feeBps`, `updatedAt`.
- **Unsigned supplementary intelligence (`supplementaryEvidence`):** `memberActive`, `outstandingDebtTinybars`, `repaymentReliabilityBps`, `revenueQuality`, `offchainRecommendedLimitTinybars`, `riskClassification`, `evidenceConfidence`, `isThinFile`, `dataFreshnessSec`, `validUntil`, `lastSettlementTx`. Consumers must enforce report max-age from the signed `updatedAt` timestamp.

---

## Temporary Public Tunnel for Testing

```bash
# Run Score API standalone on 0.0.0.0:4024
npm --workspace services run build && npm --workspace services run start:score

# Expose over temporary HTTPS tunnel (testing only, not permanent hosting)
cloudflared tunnel --url http://localhost:4024
```

## Verify an External Purchase (Public IDs Only)

After an external participant sends their Hedera account ID (`0.0.xxxxx`) and settled x402 transaction ID (`0.0.xxxxx@sec.nano`), verify against Hedera Mirror Node:

```bash
npm --workspace services run verify:external -- 0.0.123456 0.0.123456@1765000000.123456789
```
