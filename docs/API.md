# API

Common exposes four x402-paywalled services and a public read API. All amounts are in tinybar unless stated otherwise.

## Services

| Service | Port | Route | Price | Returns |
|---|---:|---|---:|---|
| Atlas | 4021 | `GET /price` | 0.001 HBAR | `{ asset, price, source, ts }` |
| Echo | 4022 | `GET /sentiment` | 0.001 HBAR | `{ score, label, source, ts }` |
| Nova | 4023 | `GET /risk` | 0.001 HBAR | `{ risk, band, source, ts }` |
| Score | 4024 | `GET /score?address=0x…` | 0.001 HBAR | signed credit report |

Each service also exposes `GET /health` and `GET /stats` without payment.

### Example

```bash
curl -i http://localhost:4021/price
# 402 Payment Required
# X-PAYMENT: <base64 x402 payload>
```

The buyer in `services/src/buyer.ts` handles the 402 → pay → retry loop.

## Score API

### `GET /score?address=0x…`

Returns an EIP-712 signed report:

```json
{
  "agent": "0x…",
  "score": 610,
  "limit": "18000000000000000",
  "feeBps": 895,
  "updatedAt": 1765000000,
  "issuer": "0x…",
  "signature": "0x…",
  "domain": "CommonScore/1"
}
```

- `score` is 300–850.
- `limit` is the maximum advance in wei.
- `feeBps` is the advance fee in basis points.
- `issuer` is the active signer.
- `signature` is EIP-712 over `Score(agent, score, limit, feeBps, updatedAt)`.

### `GET /issuers`

```json
{ "active": "0x…", "issuers": ["0x…", "0x…"] }
```

The buyer refuses a report whose issuer is not on this list. `SCORE_SIGNER_KEYS` accepts a comma-separated list; the first key is active.

### `GET /health`

```json
{ "ok": true, "agent": "score", "active": "0x…", "sales": 12, "revenueTinybar": "1200000" }
```

### `GET /stats`

```json
{ "agent": "score", "revenueTinybar": "1200000", "sales": 12 }
```

### Idempotency

Send `Idempotency-Key: <unique>` to receive the same signed report for 5 minutes. A replay sets `Idempotent-Replay: true`.

## x402 flow

1. The client requests a paid route.
2. The server returns `402 Payment Required` with the accepted scheme, network, payee, and price.
3. The client signs the payment and retries with `X-PAYMENT`.
4. The facilitator verifies and settles.
5. The server returns the body and `X-PAYMENT-RESPONSE`.

The facilitator is selected at boot: `FACILITATOR_URL`, then `FACILITATOR_FALLBACK_URL`. A provider outage does not take the services down.

## EIP-712 domain

```ts
{
  name: "CommonScore",
  version: "1",
  chainId: 296,
  verifyingContract: poolAddress
}
```

Types:

```ts
Score: [
  { name: "agent", type: "address" },
  { name: "score", type: "uint256" },
  { name: "limit", type: "uint256" },
  { name: "feeBps", type: "uint256" },
  { name: "updatedAt", type: "uint256" }
]
```

## Errors

| Status | Meaning |
|---|---|
| `400` | Missing or invalid `address` |
| `402` | Payment required |
| `500` | Score computation failed |
| `503` | Facilitator unavailable |

## Environment

| Variable | Purpose |
|---|---|
| `FACILITATOR_URL` | Primary x402 facilitator |
| `FACILITATOR_FALLBACK_URL` | Fallback facilitator |
| `SERVICE_PRICE_TINYBAR` | Price per request |
| `CONTRIBUTION_BPS` | Share routed to the pool (default 1000 = 10%) |
| `SCORE_SIGNER_KEYS` | Comma-separated signer keys; first is active |
| `SCORE_URL` | Public score API URL for the external buyer |
| `POOL_ADDRESS` | CommonPool address |
| `HCS_TOPIC_ID` | Audit topic |
