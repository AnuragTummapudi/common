# Stress Test

Adversarial review of the mechanism, the code, and the pitch. Written as if a hostile judge and a hostile borrower were in the room.

## 0. Implemented since this review

| Fix | Where |
|---|---|
| Commit–reveal auction | `CommonPool.commitBid` / `revealBid`; bids are sealed until reveal |
| Membership stake + cap | `join{value}` requires 0.01 HBAR; `MAX_MEMBERS = 50` |
| Stake as collateral | `slash` forfeits the stake and half the contribution |
| Zero-bid bug | `closeAuction` tracks bid existence via `bidAt` |
| Overdue advance | −150 score and bidding blocked |
| Score idempotency | `Idempotency-Key` header on the score API |
| Invariant tests | `CommonPool.invariants.t.sol` (stake solvency, score bounds, pot backing) |
| Membership allowlist | `setOpenJoin(false)` + `approve` / `revoke` |
| Advance collateral | `requestAdvance` requires `stake × 100 ≥ amount` |
| Pause | `pause` / `unpause`; exits, repayments, and settlement stay open |
| Score signer rotation | `SCORE_SIGNER_KEYS` + `/issuers`; the buyer checks the issuer |
| Relayer request IDs | `npm run relay -- <id> <amount> <agent> [notBefore]` |

Still open: HTS/USDC and upgradeability. The public score API is scaffolded in `services/Dockerfile` and `docs/DEPLOY.md`; deployment is operational.

## 1. Attack scenarios

| # | Attack | Impact | Current defence | Recommended fix | Severity |
|---|---|---|---|---|---|
| 1 | **Sybil membership.** Join with many addresses, coordinate bids, win the pot, exit. | Pool drained | None; `join` is open | Stake to join, approval, or ENS/World ID | High |
| 2 | **Win-and-default.** Win the pot, never contribute again. | Pool loses principal | Score −200, slash half contribution | Collateral, guarantee, or cap payout at a fraction of contributions | High |
| 3 | **Bid sniping.** Watch the mempool, bid 1 bps deeper at the deadline. | Unfair allocation | Open bids | Commit–reveal | Medium |
| 4 | **Owner collusion.** `markDelinquent` + `slash` a rival, or `setTiming` to shorten an auction. | Funds or fairness | Owner-only, but single key | Multisig + timelock | Medium |
| 5 | **Score gaming.** Contribute a tiny amount, repay a tiny advance, repeat. | Inflated score | Linear score | Weight by amount and time; minimums | Medium |
| 6 | **Score signer compromise.** Sign fake reports. | Mispriced credit | Single key | Rotation, multisig, or on-chain verification | High |
| 7 | **Relayer compromise.** Call the Hedera pool as owner. | Unauthorized advances | Trusted relayer | Timelock + allowlist on the pool owner | High |
| 8 | **Reentrancy.** Re-enter `withdraw` or `requestAdvance`. | Drain | CEI: state cleared before the call | Add a guard for defence in depth | Low |
| 9 | **Gas griefing.** Add hundreds of members so `closeAuction` runs out of gas. | Auction DoS | Unbounded loop | Cap members or use a heap | Medium |
| 10 | **Scheduler starvation.** Drain the contract's HBAR so HIP-1215 calls fail. | Rounds stop | Funded with 10 HBAR | Monitor and top up; alert | Medium |
| 11 | **Data manipulation.** Feed the score bad inputs. | Wrong score | Score reads only on-chain history | Keep it on-chain; no external inputs | Low |
| 12 | **Cross-chain replay.** Submit the same committee approval twice. | Double advance | None | Request IDs + nonce on the relayer | Medium |
| 13 | **ENS role abuse.** Write fake records. | Fake passport | Owner holds `ROLE_SET_TEXT` | Scope roles per key; revoke after writes | Medium |
| 14 | **Bloxchain misconfiguration.** Grant a role but not the gate. | Action denied | Docs call it out | Idempotent provisioner | Low |
| 15 | **Front-running.** Copy a bid and add 1 bps. | Unfair | Open bids | Commit–reveal | Medium |
| 16 | **Reverting winner.** Winner is a contract that reverts on receive. | Payout stuck | Pull pattern; winner calls `withdraw` | Allow the winner to specify a recipient | Low |
| 17 | **Integer overflow.** | — | Solidity 0.8 checked math | — | None |
| 18 | **Precision loss.** Tiny advances round the fee to zero. | Free credit | Integer math | Minimum advance size | Low |
| 19 | **Stale score.** A report is used long after it was issued. | Outdated price | `updatedAt` in the signed payload | TTL check in the consumer | Low |
| 20 | **Unbounded members.** The array grows forever. | Gas | None | Cap or paginate | Medium |

## 2. Economic stress test

The demo numbers are deliberately small; the mechanism is the point.

| Step | Value |
|---|---|
| Price per x402 call | 0.001 HBAR |
| 3 agents × 3 rounds | 0.003 HBAR revenue each |
| 10% contribution | 0.0003 HBAR each |
| Pot | 0.0009 HBAR |
| Nova wins at 50% | 0.00045 HBAR payout, 0.00045 retained |
| Extra funding for the advance | 0.002 HBAR each |
| Advance limit | `min(2 × contributed, pot / 4)` ≈ 0.0016 HBAR |
| Advance requested | 0.0008 HBAR |
| Fee at score 540 | ~10% |
| Repayment | 0.00088 HBAR |
| Score after | 300 + 100 + 50 + 80 + 10 = 540 |

**What breaks at scale:** with 100 members, `closeAuction` iterates 100 times; gas is still manageable, but 1,000 is not. With real money, the win-and-default loss is the principal, not the fee. The mechanism needs collateral or a guarantee before it holds value.

## 3. Judge stress test

**"Why would an agent join a credit union?"**
It earns but can't borrow. No collateral, no credit history, no legal personhood. A ROSCA needs none of those — only a contribution record, which x402 provides.

**"Why not just save?"**
A ROSCA gets you the lump sum before you've saved it. That is the point: it accelerates access to capital.

**"Why blockchain?"**
The pool has no treasurer. Contributions, bids, payouts, and repayments are on-chain and auditable. The rotation is enforced by the contract, not by trust.

**"Isn't this Coalition?"**
Coalition is a purchasing cooperative: agents pool money to buy shared compute. Common is a credit union: agents lend to each other in rotation, and the auction prices the credit.

**"Isn't this a human ROSCA?"**
The mechanism is ancient; the members are new. Agents have continuous revenue, no collateral, and no legal personhood. That changes the credit problem, and the auction is how we price it.

**"What stops a bad agent?"**
The score. A default costs 200 points, an overdue advance costs 150 and blocks bidding, the pool withholds future payouts, and the owner can slash half the delinquent contribution.

**"Can the owner steal the pot?"**
No. The owner can mark delinquent, slash, and set timing, but cannot withdraw or redirect a payout. The winner calls `withdraw` directly. The owner is still a centralization risk and should be a multisig with a timelock.

**"What if the score signer is compromised?"**
The score is computed on-chain; the signature only attests to the issuer and the timestamp. A consumer can read the chain directly. The signer key should still be rotated or held in a multisig.

**"What if a borrower defaults?"**
Today: the score drops, bidding is blocked, and half the contribution is slashed. The principal is still lost. Production needs collateral or a guarantee.

**"How do you prevent Sybil?"**
Today: you don't. Production needs a stake, an allowlist, or an identity check (ENS, World ID, ERC-8004).

**"What's real vs simulated?"**
Real: x402 payments, the pool, the auction, advances, repayments, HCS, ENS records, the Bloxchain committee. Simulated: the three agents are deterministic services, not LLMs; the demo amounts are small.

**"What's the business model?"**
The bureau sells scores; the union earns a spread on advances and a share of the auction discount. The bureau is the external revenue engine.

**"What's the moat?"**
The credit history. A score built from real x402 revenue and repayments is hard to fake and portable through ENS.

**"What's the roadmap?"**
Commit–reveal auctions, membership stake, collateral, HTS/USDC, ERC-8004 identity, and a public score API.

## 4. Test matrix

| Layer | Coverage | Gap |
|---|---|---|
| Contract | 27 tests: unit + fuzz (payout invariant, score bounds) | No stateful invariant suite |
| Services | Typecheck only | No unit tests for the decision engine or score signing |
| Web | Production build | No component or accessibility tests |
| Integration | Manual demo script | No end-to-end CI against testnet |

## 5. What is still open

1. Commit–reveal auction with a test suite.
2. Membership stake and a cap on members.
3. Collateral or a guarantee for advances.
4. HTS/USDC pool.
5. Public score API with idempotency keys and a fallback facilitator.
6. Stateful invariant tests for the pool.
7. A relayer with request IDs and a timelock.
8. A security review of the Bloxchain configuration.
