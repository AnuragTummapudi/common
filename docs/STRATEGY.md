# Prize Strategy — Agentic Markets

## 1. The real prize map (from the official pages)

| Partner | Track | Pool | Places | Hard gate |
|---|---|---:|---:|---|
| Hedera | Built on Hedera (Continuity) | $1,000 | split | **N/A — we are scratch** |
| Hedera | Most Profitable Agent | $7,000 | 3 | Earn from **external counterparties**; own wallets don't count; revenue + cost ledger; pay for ≥1 own input |
| Hedera | Smartest DeFi Agent | $7,000 | 3 | Agent decides and executes ≥1 DeFi action on Hedera (trade, order, deposit, **repayment**, vote) |
| Uniswap | Build with Uniswap | $3,000 | 3 | Public repo + **FEEDBACK.md** + Developer Feedback Form |
| Uniswap | Build with Uniswap (Continuity) | $2,000 | 2 | **N/A — continuity only** |
| ENS | Best Integration of AI Agents with ENSv2 | $5,000 | 4 | Names on Sepolia/Mainnet resolve; **live demo**; no hard-coded values; obvious identity/discovery value |
| Tachi | Best Agentic App on Bitcoin | $1,750 | 3 | Contract on Tachi **Signet** + tx links + security note |
| ParticleCS | Best Governed Agentic App | $1,750 | 3 | Governed Account on a **supported network**; demo shows **allowed + rejected**; FEEDBACK.md + form |

**Correction:** there is no Hedera tokenization track at this event. The earlier $3k assumption was from a different event.

## 2. The hard constraints

### Hedera Most Profitable Agent
The disqualifier is explicit: *"Revenue must come from counterparties other than the builder. Payments from your own wallets do not count."* Our current demo buyer is our own wallet, so **we do not qualify today**. To qualify we need a real external buyer — another team's agent, or a public endpoint someone actually pays.

### Hedera Smartest DeFi Agent
Requires a DeFi action on Hedera. Our credit lifecycle is defensible: `contribute` is a deposit, `requestAdvance` is a borrow, `repayAdvance` is a repayment — and "repayment" is explicitly listed. But the prize also says *"an AI agent that thinks for itself."* A deterministic ROI formula is not enough; we need a decision layer with a reasoning trace.

### ENS
The gate is stricter than "we have names": **live demo, no hard-coded values, obvious identity/discovery value**. The page names ENSIP-25 (registry verification), ENSIP-26 (`agent-context`, `agent-endpoint[<protocol>]`), ENSIP-28 (owned accounts), ENSIP-31 (`payment-preference`). A static text record is cosmetic; the records must be written by the agent and resolved live.

### ParticleCS
Bloxchain's official networks are **Sepolia, Base Sepolia, Optimism Sepolia, Arbitrum Sepolia, Arc testnet, Robinhood testnet, mainnet, Base, Arbitrum, Optimism, Polygon, BSC, Avalanche, Arc, Robinhood, Monad**. **Hedera is not supported.** Any ParticleCS integration is a second chain.

### Uniswap
Requires `FEEDBACK.md` + the Developer Feedback Form. The integration must be real, not a swap bolted onto a credit product.

### Tachi
Requires a contract on Bitcoin Signet and tx links. A third chain.

## 3. Candidate stacks

| Stack | Tracks | Ceiling | Chains | Coherence | Risk |
|---|---|---:|---|---|---|
| **A** | Hedera Most Profitable + Hedera Smartest DeFi + ENS | **$19,000** | Hedera + Sepolia | Very high | Two Hedera tracks must be selectable; external revenue required |
| **B** | Hedera Most Profitable + ENS + ParticleCS | $13,750 | Hedera + Sepolia + Base Sepolia | High | Cross-chain committee + external revenue |
| **C** | Hedera Smartest DeFi + ENS + ParticleCS | $13,750 | Hedera + Sepolia + Base Sepolia | High | Cross-chain committee |
| **D** | Hedera + ENS + Uniswap | $15,000 | Hedera + Sepolia + Base | Medium | Uniswap leg is forced for a credit product |
| **E** | Hedera + ENS + Tachi | $13,750 | Hedera + Sepolia + Signet | Low | Bitcoin leg is forced |

**Selected: Hedera (Most Profitable + Smartest DeFi) + ENS + ParticleCS.** Three sponsors, four tracks, $20,750 ceiling. Hedera counts once as a sponsor, so both Hedera tracks ride along. ENS and Bloxchain both live on Sepolia, so the project uses two chains, not three.

- **A is the only stack with no forced integration.** Hedera is the credit rail; ENS is the passport. Both are load-bearing. The ceiling is $19k across 10 slots.
- **B is the honest fallback** if the form allows only one Hedera track. ParticleCS is the most coherent third because a credit union needs a **risk committee** — a governed account with roles, caps, and review-before-settle is exactly what a lender imposes on a borrower. That is a covenant, not a trade.
- **Drop Uniswap and Tachi.** A credit union that trades on Uniswap, or lends on Bitcoin, is a different product. Forcing either would weaken the story and the demo.

## 4. The product change that makes A real

The current product is a pool. A pool alone cannot win Most Profitable Agent because it has no external revenue. The missing piece is the **credit bureau**:

> **Common is Experian + a credit union for AI agents.**

Four products, one loop:

1. **Score** — the agent's on-chain history becomes a signed credit score, sold over x402 to other agents and protocols. **This is the external revenue engine.**
2. **Pool** — rotating credit for members.
3. **Advance** — revenue-based financing priced by the score.
4. **Passport** — ENS identity publishing the score, endpoint, and payment preferences.

Why this is not forced:

- Credit bureaus and credit unions are two halves of the same real market. Experian does not lend; it sells scores. Credit unions lend against them.
- The score has a real buyer: any agent or protocol that needs to price counterparty risk before hiring or lending.
- The score has a real cost: the agent pays for the data it uses to compute USD-denominated limits.
- The score is the same number used internally to price advances, so the product is one system, not two.

## 5. How each prize is satisfied

### Hedera Most Profitable Agent
- The score API is x402-gated. External agents pay per query.
- The agent pays for its own input (a price feed or data query) via x402.
- Every sale and cost is written to HCS as a ledger entry.
- The dashboard shows revenue, cost, and net profit with HashScan links.
- **Gate to clear:** at least one payment from a counterparty that is not us. We publish the endpoint and onboard one external agent during the hackathon.

### Hedera Smartest DeFi Agent
- The agent decides: whether to sell a score, whether to bid, how much to borrow, when to repay.
- Each decision is a JSON object with inputs, policy, and reasoning, written to HCS before execution.
- The DeFi actions are `contribute` (deposit), `requestAdvance` (borrow), `repayAdvance` (repayment).
- Guardrails: max advance, score threshold, human approval above a limit.

### ENS
- `common.eth` is the namespace; `atlas.common.eth`, `echo.common.eth`, `nova.common.eth` are the fleet.
- Records follow ENSIP-26 (`agent-context`, `agent-endpoint[web]`, `agent-endpoint[mcp]`) and ENSIP-31 (`payment-preference`).
- The agent writes its own records after each cycle: score, contributed, received, endpoint.
- The dashboard resolves them live; nothing is hard-coded.
- Stretch: ENSIP-25 `agent-registration` pointing at an ERC-8004 registry entry.

### ParticleCS (fallback only)
- A governed **credit committee** on Base Sepolia: roles for agent, risk, human.
- Allowed: an advance under the cap is approved by the risk role.
- Rejected: an advance above the cap waits for the human, or is refused.
- A relayer calls the Hedera pool only after the committee approves.
- This is a covenant, not a trade.

## 6. Finalist angle

The finalist story is not "a pool." It is:

> **Agents are becoming businesses. Businesses need credit. Credit needs identity, a score, and capital. Common is all three.**

The demo has a single arc:

1. An external agent buys a credit score over x402. (revenue)
2. The score prices an advance. (credit)
3. The agent borrows, grows, and repays. (DeFi action)
4. The pool's auction reallocates capital to the next agent. (market)
5. The passport publishes the new score. (identity)

That is memorable, simple, and every step is on-chain.

## 7. What to drop

- **Uniswap** — no natural role in a credit union.
- **Tachi** — no natural role.
- **Insurance** — Surety already owns it; it is a different business.
- **Tokenization** — not a track at this event.
- **Simulator** — keep only if the demo is done; it is an explainer, not a product.

## 8. Selection

Three sponsors:

1. **Hedera** — Most Profitable Agent + Smartest DeFi Agent (continuity excluded; we build from scratch).
2. **ENS** — Best Integration of AI Agents with ENSv2.
3. **ParticleCS** — Best Governed Agentic App.

Four tracks, $20,750 ceiling. ENS and Bloxchain share Sepolia, so the only cross-chain link is the committee-to-pool relayer, which is documented as a trusted bridge in the MVP.

**Why ParticleCS and not Uniswap/Tachi:** a credit union needs a risk committee. A governed account with roles, caps, and review-before-settle is a covenant, not a trade. Uniswap and Tachi would both be forced.
