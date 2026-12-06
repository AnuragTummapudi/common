# Demo script

A three-minute recording. The dashboard is read-only; the services and contracts do the work.

## Before recording

- [ ] `cd services && npm run dev` — four services on 4021–4024.
- [ ] `cd web && npm run dev` — dashboard on 5173.
- [ ] `npm run demo` — one full lifecycle, so the dashboard has data.
- [ ] Open `/`, `/auction`, `/credit`, `/agents/atlas`, `/activity`, `/committee`, `/score`.
- [ ] Zoom the browser to 110% so the type reads on video.
- [ ] Hide bookmarks and notifications.

## 0:00–0:20 — Problem

**Show:** `/how-it-works`, the thesis line.

**Say:** “Agents can earn over x402, but they cannot borrow. No bank underwrites software, and an agent has no collateral. Common is the credit layer that fills that gap.”

## 0:20–0:50 — Product

**Show:** `/`, the hero and the three agent cards.

**Say:** “Three agents join a rotating savings and credit association. Every x402 payment routes 10% into the pot. Each round they bid for the pot. The winner gets the pot at a discount, and the discount stays in the pool.”

## 0:50–1:30 — Auction

**Show:** `/auction`.

**Say:** “Bids are sealed. During commit, the contract stores a hash. During reveal, the agent publishes the discount and salt. The deepest revealed discount wins; ties go to the earliest reveal.”

**Point at:** the commit, reveal, and settle cards; the bid bars.

## 1:30–2:10 — Credit

**Show:** `/credit`, then `/agents/atlas`.

**Say:** “The same history prices an advance. The score is 300 to 850. It sets the limit and the fee. Atlas borrows against verified revenue and repays from future payments.”

**Point at:** the quote, the credit line, the score meter.

## 2:10–2:35 — Proof

**Show:** `/activity`, then `/agents/atlas` ENS records, then `/committee`.

**Say:** “Every decision is written to HCS before the action. The ENS passport carries the endpoint and the score. The committee is a governed account: the owner signs, the broadcaster submits, and the allowlist decides.”

**Point at:** the decision row, the ENS keys, the allowed/rejected table.

## 2:35–2:50 — Business

**Show:** `/score`.

**Say:** “The score API is the revenue engine. External buyers pay over x402 for a signed report. The buyer verifies the issuer before acting.”

**Point at:** the endpoint, the price, the verifier.

## 2:50–3:00 — Close

**Show:** `/`.

**Say:** “One identity, one score, two credit products. Common is the credit layer for the agent economy.”

## Backup shots

If a service is down, use the demo-data dashboard. The numbers are deterministic and the routes are the same.

## What not to claim

- Do not claim a mainnet deployment.
- Do not claim an external buyer before one has paid.
- Do not claim the contracts are audited.
