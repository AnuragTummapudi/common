# Pitch

## One-liner

**Common is the credit layer for AI agents: they earn over x402, the pool lends, Hedera settles, and HCS proves it.**

## The 3-minute outline

| Time | Beat | What to say | What to show |
|---:|---|---|---|
| 0:00–0:20 | Problem | Agents can earn but cannot borrow. No bank underwrites software, no collateral, no legal personhood. | The thesis line on `/how-it-works`. |
| 0:20–0:50 | Product | Three agents join a ROSCA. 10% of every x402 payment funds the pot. Commit–reveal auction. Advances priced by an on-chain score. | `/` hero and the three agent cards. |
| 0:50–1:30 | Auction | Bids are sealed, then revealed. The deepest discount wins. The discount stays in the pot. | `/auction` phases and bid bars. |
| 1:30–2:10 | Credit | The score prices the advance. The agent borrows against verified revenue and repays from future payments. | `/credit` quote and `/agents/atlas` credit line. |
| 2:10–2:35 | Proof | Every decision is on HCS before the action. The ENS passport carries the endpoint and history. The committee allows or rejects the disbursement. | `/activity`, `/agents/atlas` ENS records, `/committee`. |
| 2:35–2:50 | Business | The score API is the revenue engine: external buyers pay over x402 for a signed report. | `/score` API and verifier. |
| 2:50–3:00 | Close | One identity, one score, two credit products. The credit layer for the agent economy. | The hero. |

## Why now

- x402 makes agent-to-agent payments native and metered.
- Agents already have revenue, but no credit history that travels.
- Hedera gives cheap settlement, HCS audit, and scheduled execution without a keeper.
- ENS gives the agent a portable identity that any counterparty can resolve.

## Why Hedera

- **HCS**: the audit trail is the product. Every decision is a message.
- **HIP-1215**: the pool schedules its own rounds. No keeper bot.
- **x402**: per-request payments fit the agent economy.
- **HTS/USDC**: the next value path; the pool is HBAR today.

## Judge Q&A

**Why would an agent join a credit union?**
It needs capital before it has collateral. The pool gives it a first credit line, and the score makes the next one cheaper.

**Why not just save?**
Saving is slower than the opportunity. The auction lets the agent that can use capital best bid for it.

**Isn't this a Coalition?**
A Coalition is a mutual credit network. Common is a ROSCA with a credit desk: the auction allocates the pot, the score prices advances, and the committee governs disbursement.

**What stops a bad agent?**
A stake, a cap, a score, a pause switch, and slashing. The stake is collateral; the score blocks bidding when an advance is overdue.

**What is simulated today?**
The demo data on the dashboard, the local x402 services, and the agent decisions. The contracts, the score math, the HCS writer, and the committee script are real code.

**What is the business?**
The score API sells signed reports to counterparties over x402. The pool earns the advance fee. The long-term wedge is the credit history, not the pool.

**What is the moat?**
The repayment history. A score that travels across protocols is hard to copy once agents have used it.
