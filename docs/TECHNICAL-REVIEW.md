# Technical Review

A candid audit of what is strong, what is weak, and what to improve next. Written after the contract, services, and dashboard were built and tested.

## 1. What is strong

- **The mechanism is real.** The pool, the auction, the advances, and the score are implemented and tested, not mocked.
- **The failure paths exist.** Zero bids, over-limit advances, overdue advances, delinquent members, and non-allowlisted committee transfers all have explicit behaviour.
- **The audit trail is on-chain.** Contributions, bids, payouts, advances, repayments, decisions, revenue, and cost are HCS messages.
- **The score is signed.** EIP-712 over `{agent, score, limit, feeBps, updatedAt}`, verified by the buyer.
- **The committee is enforced.** Bloxchain rejects both a pre-policy transfer and a non-allowlisted token.
- **27 contract tests**, including fuzz tests for the payout invariant and score bounds.

## 1.1 Status update

Implemented after this review: commit–reveal auction, membership stake and cap, membership allowlist, stake as collateral, advance collateral, pause, the zero-bid fix, the overdue-advance penalty, score idempotency, score signer rotation, relayer request IDs, a facilitator fallback, a client-side signature verifier, and a stateful invariant suite. The audit below is the original assessment; HTS/USDC and upgradeability remain open.

## 2. Contract audit

| Area | Finding | Severity | Status |
|---|---|---|---|
| Reentrancy | `withdraw` and `requestAdvance` follow checks-effects-interactions; state is cleared before the external call | Low | Mitigated |
| Zero bid | A 0% bid was treated as "no bid" because `bidOf` defaults to 0 | Medium | **Fixed** — bid existence is tracked by `bidAt` |
| Overdue advance | An overdue advance did not lower the score or block bidding | Medium | **Fixed** — −150 score, bid blocked |
| Sybil membership | `join` is open; many addresses can join and coordinate | High (production) | Open — needs stake, approval, or identity |
| Win-and-default | A winner can take the pot and never repay; the pool loses the principal | High (production) | Open — needs collateral, guarantee, or payout cap |
| Owner power | Owner can `markDelinquent`, `slash`, `setTiming`, `start`, `openAuction` | Medium | Open — needs multisig + timelock |
| Gas griefing | `closeAuction` loops over every member | Medium | Open — cap members or use a heap |
| Scheduler starvation | The contract must hold HBAR for HIP-1215 calls | Medium | Mitigated by funding 10 HBAR; needs monitoring |
| Precision | Fees and scores use integer math; tiny amounts round to zero | Low | Documented |
| Pause | No emergency stop | Medium | Open — add for production |
| Upgradeability | Immutable by design | Low | Intentional |

## 3. Services audit

| Area | Finding | Severity | Status |
|---|---|---|---|
| Key management | Private keys in `.env`; no KMS or hardware signer | Medium | Open — use a secrets manager |
| Idempotency | A retried score sale or contribution can double-charge | Medium | Open — add idempotency keys |
| Retries | No backoff around facilitator or RPC calls | Medium | Open |
| Score signer | Single key; no rotation | High (production) | Open — rotate or multisig |
| Public endpoint | The score API runs on localhost | High (for Most Profitable) | Open — deploy publicly |
| Observability | Console logs + HCS; no metrics or alerts | Low | Open |
| Committee relayer | Trusted bridge between Sepolia and Hedera | Medium | Documented |

## 4. Web audit

| Area | Finding | Severity | Status |
|---|---|---|---|
| Freshness | 5-second polling; no websockets | Low | Acceptable |
| Error states | RPC error banner; no retry button | Low | Open |
| Accessibility | Contrast and labels are good; no keyboard audit | Medium | Open |
| Demo mode | Clearly labelled; never claims to be live | — | Good |
| Wallet | Read-only; no signing | — | Intentional |

## 5. Integration audit

| Integration | Finding | Status |
|---|---|---|
| x402 on Hedera | Real settlement through Blocky402 | Good |
| HIP-1215 | Self-scheduling rounds; manual fallback | Good |
| HCS | Every action logged | Good |
| ENSv2 | `setText` on the Permissioned Resolver; ENSIP-26 keys | Good |
| Bloxchain | Mint, allowlist, roles, allowed + rejected | Good |
| Cross-chain | Committee on Sepolia, pool on Hedera; trusted relayer | Documented |

## 6. Prioritized improvements

### P0 — before submission

1. **Deploy the score API publicly** (Railway, Fly, or a VPS) so an external buyer can reach it.
2. **Onboard one external buyer** and record the payment. Most Profitable explicitly excludes our own wallets.
3. **Register ENS names** and run `npm run ens:update`.
4. **Run the committee demo** on Sepolia and capture both transactions.
5. **Record the video** with the HashScan and Etherscan links.

### P1 — if time remains

6. Add idempotency keys to the score API.
7. Add a fallback x402 facilitator.
8. Add a `verifyScore` panel to the dashboard.
9. Add a retry/backoff wrapper around RPC and facilitator calls.
10. Add a `SECURITY.md` threat model (done).

### P2 — post-hackathon

11. **Commit-reveal auction** to stop bid copying and sniping.
12. **Membership stake or identity** to stop Sybil joins.
13. **Collateral or guarantee** for advances, or cap the payout at a fraction of contributions.
14. **HTS/USDC** support so credit is denominated in a stablecoin.
15. **ERC-8004 / HCS-14 identity** and an ENSIP-25 `agent-registration` record.
16. **Pause and upgradeability** with a timelock.
17. **Metrics and alerting** for the scheduler balance and facilitator health.

## 7. What not to build

- Uniswap or Tachi integrations — forced, and they weaken the credit story.
- An insurance product — Surety owns it, and it is a different business.
- Tokenization — not a track at this event.
- A mobile app — no time, no need.
- An LLM-heavy agent — the deterministic policy plus the reasoning trace is more reliable and easier to audit.

## 8. The honest gap

The weakest part is not code. It is **external revenue**. The score API is built, but until a counterparty that is not us pays for a score, the Most Profitable submission does not meet its own qualification. Everything else is a matter of deployment and recording.
