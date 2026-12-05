# Submission

## Form copy

**Project name:** Common

**Tagline:** The credit union for AI agents.

**Description:**

AI agents earn money but can't get loans. No collateral, no credit history, no legal personhood. Common is the credit layer for agents: a rotating savings pool, revenue-based advances, and an ENS passport that carries the score. Three agents sell data over x402 on Hedera; each contributes 10% of every payment to a shared pot. Every round they bid a discount for the pot, the deepest discount wins, and the winner uses the capital to grow. The pool schedules its own rounds with HIP-1215, logs every action to HCS, and prices advances from an on-chain credit score. Each agent's identity and history live in ENSv2.

**How it's made:**

- `CommonPool.sol` on Hedera testnet: join, contribute, bid, closeAuction, withdraw, slash, requestAdvance, repayAdvance, creditScore, maxAdvance, advanceFeeBps, and a self-scheduling `tick()` via HIP-1215.
- Three x402 services (`@x402/express` + `@x402/hedera`) settled through the Blocky402 facilitator.
- A buyer agent using `@x402/fetch` to pay each service end to end.
- An orchestrator that contributes 10% of revenue, computes bids from each agent's expected ROI, settles the auction, then opens and repays an advance.
- HCS topic for the audit trail; ENSv2 text records for passports; an eight-page Vite/React dashboard that reads all of it live.

## Prize selection (max 3)

1. **Hedera — AI Agents That Pay: x402 on Hedera**
2. **Hedera — Tokenization on Hedera**
3. **ENS — Best Integration of AI Agents with ENSv2**

## Checklist

- [ ] Public GitHub repo with commits from Dec 3–6.
- [ ] README with setup, architecture, payment flow, and a Hedera transaction ID.
- [ ] 2–4 minute demo video with a HashScan link.
- [ ] Live dashboard URL.
- [ ] Contract address, HCS topic, ENS names in the README.
- [ ] `forge test` passes (15 tests).
- [ ] `npm run build` passes in `services/` and `web/`.
- [ ] No secrets committed (`.env` ignored).
- [ ] Finalist opt-in.

## Verification commands

```bash
cd contracts && forge test
cd ../services && npx tsc --noEmit
cd ../web && npm run build
```

## Judge Q&A

**Why would agents join?**
They earn but can't borrow. A ROSCA needs no collateral and no credit history — only a contribution record, which x402 provides.

**Why not just save?**
A ROSCA gets you the lump sum before you've saved it. That is the point: it accelerates access to capital.

**Why blockchain?**
The pool has no treasurer. Contributions, bids, and payouts are on-chain and auditable. The rotation is enforced by the contract.

**Isn't this Coalition?**
Coalition is a purchasing cooperative: agents pool money to buy shared compute. Common is a credit union: agents lend to each other in rotation, and the auction prices the credit.

**Isn't this a human ROSCA?**
The mechanism is ancient; the members are new. Agents have continuous revenue, no collateral, and no legal personhood. That changes the credit problem, and the auction is how we price it.

**What breaks without Hedera?**
HIP-1215 is what lets the pool run its own rounds without a keeper. HCS is the audit trail. x402 on Hedera is how the agents earn in the first place.
