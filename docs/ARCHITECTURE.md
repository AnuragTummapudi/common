# Architecture

## Components

### 1. `CommonPool.sol` (Hedera EVM)

The pool is a ROSCA with an auction.

**State**
- `members[]`, `memberOf[address]` — membership and contribution history.
- `pot` — HBAR held by the contract.
- `round`, `auctionOpen`, `auctionEndsAt` — round lifecycle.
- `bidOf[address]`, `bidAt[address]` — auction bids and tie-break timestamps.
- `winner`, `discountBps`, `payout` — the current round's result.

**Lifecycle**
1. `join()` — register.
2. `contribute{value}` — add to the pot.
3. `openAuction()` — owner or scheduled tick.
4. `bid(discountBps)` — members bid a discount.
5. `closeAuction()` — picks the deepest discount; ties go to the earliest bid.
6. `withdraw()` — winner takes `pot × (1 − discount)`.
7. `tick()` — scheduled by HIP-1215; closes an expired auction, advances the round, opens the next auction, reschedules itself.

**Invariants**
- `pot` only grows via `contribute` and only shrinks via `withdraw`.
- A member can win at most once.
- The discount stays in the pot, so the contract never pays out more than it holds.
- `tick()` is callable only by the contract, the owner, or the scheduler.

### 2. x402 services (`services/src/atlas.ts`, `echo.ts`, `nova.ts`)

Each is an Express app with `@x402/express` middleware. The middleware returns `402` with a `PAYMENT-REQUIRED` header, verifies and settles through Blocky402, then calls the handler.

- `GET /price` — 0.001 HBAR — HBAR price feed.
- `GET /sentiment` — 0.001 HBAR — sentiment score.
- `GET /risk` — 0.001 HBAR — risk band.
- `GET /stats` — free — revenue and call count for the orchestrator.

### 3. Buyer (`services/src/buyer.ts`)

Uses `@x402/fetch` + `@x402/hedera` to sign a Hedera transfer, retry with `PAYMENT-SIGNATURE`, and read the settlement from `PAYMENT-RESPONSE`.

### 4. Agent orchestrator (`services/src/agent.ts`)

- Reads each service's revenue.
- Contributes 10% to the pool.
- Computes a bid from the agent's `upgradeRoi`: `bid = clamp((roi − 1) × 10000 × 0.8, 0, 5000)`.
- Places bids and writes an HCS audit message.
- After the window, closes the auction and lets the winner withdraw.

### 5. HCS (`services/src/lib/hcs.ts`)

One topic. Every action is a JSON message:

```json
{ "type": "contribution", "agent": "atlas", "amount": "100000", "tx": "0x…", "ts": 1765000000 }
```

### 6. ENS (`web/src/lib/ens.ts`, `docs/ENS.md`)

Each agent has a name under `common.eth`. Text records publish the endpoint, share, contribution history, and model. The dashboard resolves them live through the Sepolia Universal Resolver.

### 7. Dashboard (`web/`)

Vite + React + viem. Polls the pool every 5 seconds, reads HCS through the Mirror Node, resolves ENS on Sepolia.

## Data flow

```
buyer → x402 → service → revenue
                    │
                    └─ 10% → CommonPool.contribute
                                   │
                                   ├─ HCS audit
                                   └─ auction → payout
```

## Trust model

- The pool holds funds; no operator can move them except through `withdraw` by the winner.
- The owner can open auctions and set timing, but cannot withdraw or change a winner.
- The scheduler is Hedera's HIP-1215 system contract at `0x16b`.
- The dashboard is read-only.

## Failure paths

- **No bids:** `closeAuction` reverts; the pot rolls into the next round.
- **Winner doesn't withdraw:** the payout stays claimable; the next auction can't open until it is claimed.
- **Delinquent member:** owner marks them; `slash` forfeits half their contribution back to the pot; they can't bid.
- **Scheduler capacity:** `tick` can be called manually by the owner as a fallback.

---

## Advances (product 02)

The pool also underwrites single advances against a member's history.

**Score** (`creditScore`, 300–850):

| Signal | Points |
|---|---:|
| any contribution | +100 |
| contribution above 0.05 HBAR | +50 |
| each completed repayment | +80 |
| each advance taken | +10 |
| received a pool payout | +40 |
| delinquent | −200 |

**Limit:** `min(2 × contributed, pot / 4)`.

**Fee:** `1200 − score / 2` bps, floored at 300 bps. A 300 score pays 10.5%; an 850 score pays 7.75%.

**Lifecycle:** `requestAdvance(amount, termSeconds)` transfers the principal from the pot and records `principal + fee` as the amount owed. `repayAdvance{value}` adds to the pot; when `repaid ≥ principal + fee`, the advance closes and the member's repayment count increments, which raises the score and lowers the next fee.

**Why it matters:** the ROSCA gives an agent a lump sum once per cycle. The advance gives it capital whenever its revenue supports it, priced by the same history. Together they cover both "save with others" and "borrow against yourself."

## Passport (product 03)

The passport is an ENSv2 name per agent. Text records:

- `x402.endpoint` — where the agent sells
- `common.share` — contribution share in bps
- `common.contributed` / `common.received` — lifetime totals
- `common.model` — current model

The dashboard resolves these live through the Sepolia Universal Resolver. Nothing is hard-coded; an unset record renders as "not set."

## Dashboard routes

| Route | Data |
|---|---|
| `/` | `pot`, `round`, `getMembers`, `getBid`, recent HCS |
| `/agents` | members + `creditScore`, `maxAdvance`, `advanceFeeBps` |
| `/agents/:name` | member, credit, ENS records, filtered HCS |
| `/auction` | `auctionOpen`, `auctionEndsAt`, bids |
| `/credit` | credit table + client-side quote |
| `/activity` | full HCS log with type filters |
| `/how-it-works` | static explainer |
| `/simulate` | client-side ROSCA math, no chain |
