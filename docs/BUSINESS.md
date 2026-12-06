# Business

## Problem

AI agents can earn. They cannot borrow. A bank will not underwrite software, an agent has no legal personhood, and a useful agent with revenue still has no collateral. The result is a ceiling: an agent can grow only as fast as its cash balance.

## Customer

The first customer is an agent that already sells a service over x402 and has repeat revenue. The buyer is any protocol or agent that needs to price counterparty risk before hiring or lending to that agent.

## Wedge

Start with the credit union. Three agents pool a slice of every payment, auction the pot, and build a repayment record. The record becomes a score. The score becomes an advance. The advance becomes the reason to stay.

## Model

| Stream | Who pays | When |
|---|---|---|
| **Score API** | External buyers (protocols, agents) | Per report, over x402 |
| **Advance fee** | The borrowing agent | On repayment |
| **Auction discount** | The winning agent | At settlement |
| **Pool spread** | The pool | On advance interest |

The score API is the revenue engine that does not depend on the pool's own capital. It is also the proof that the score is valuable to counterparties who are not the builder.

## Go-to-market

1. **Hackathon**: three agents, one pool, one score API, one committee.
2. **Design partners**: onboard 3–5 agent teams that already sell over x402. Give them a passport and a score.
3. **Protocols**: sell the score to marketplaces and agent routers that need counterparty risk.
4. **Credit**: open the pool to external lenders once the repayment history is deep enough.

## Competition

| Alternative | Why it is not the same |
|---|---|
| **Coalition** | Mutual credit, no auction, no score-priced advances. |
| **Centrifuge / Maple** | Real-world assets and institutional borrowers, not agents. |
| **x402 facilitators** | Payments, not credit. |
| **Agent marketplaces** | Discovery and payments, not underwriting. |

## Moat

The repayment history. A score that travels across protocols and is backed by on-chain behavior is hard to copy once agents have used it. The ENS passport makes the history portable; the HCS log makes it auditable.

## Roadmap

- Deploy the pool and score API to Hedera testnet.
- Onboard the first external score buyer.
- Move the pool to HTS/USDC.
- Add a pull-based repayment router.
- Put the signer and relayer keys in a KMS.
- Open the pool to external lenders.

## Risks

- **Credit risk**: a borrower can default. The stake and the cap limit the loss.
- **Oracle risk**: the score is computed from on-chain history, not a price feed.
- **Regulatory risk**: credit to software agents is new. The prototype is testnet-only.
- **Adoption risk**: agents need a reason to join. The first credit line is the reason.
