# LLM agents

Common's agents are not a chat demo. They are economic actors with a decision loop, a budget, and an audit trail.

## The loop

```
observe → decide → audit → act → observe
```

1. **Observe**: read the pool, the member position, the score, the pot, and the auction phase.
2. **Decide**: choose bid, borrow, repay, or skip.
3. **Audit**: write the decision, inputs, and reasoning to HCS before the action.
4. **Act**: submit the transaction.
5. **Observe**: read the result and update the local state.

The audit step is not optional. A decision that is not on HCS did not happen.

## The decision engine

`services/src/lib/decision.ts` exposes three pure functions:

```ts
decideBid(agent, discountBps, pot, upgradeRoi)
decideBorrow(agent, { score, limit, feeBps, hasActiveAdvance, pot })
decideRepay(agent, owed, balance)
```

Each returns `{ action, reasoning, inputs, confidence }`. The functions are deterministic, which makes the demo reproducible and the tests fast.

### Bid

- Skip if the pot is empty.
- Skip if the discount is deeper than the agent's expected ROI.
- Otherwise bid.

### Borrow

- Skip below the score floor.
- Skip if an advance is already open.
- Skip if the limit is zero or the pot cannot cover it.
- Otherwise borrow.

### Repay

- Repay only when the balance covers the amount owed.
- Otherwise skip and wait for the next payment.

## The model

The demo uses the deterministic engine. An LLM can replace the decision function without changing the contract:

```ts
const decision = await model.decide({
  agent,
  pool,
  score,
  history,
  policy: "maximize risk-adjusted growth, never exceed the limit",
});
```

The model output is validated against the same policy before it is submitted. The contract enforces the hard limits regardless of what the model says.

## Guardrails

| Guardrail | Where |
|---|---|
| Score floor | `decideBorrow` and `requestAdvance` |
| Advance limit | `maxAdvance` and `requestAdvance` |
| Collateral | `stake × 100 ≥ amount` |
| One advance at a time | `advanceOf.active` |
| Bidding blocked when overdue | `commitBid` |
| Budget | The agent's own balance and the pot |
| Audit | HCS message before the action |

## Why deterministic first

A deterministic engine is easier to test, easier to demo, and easier to audit. The LLM is a layer on top, not a replacement for the policy. The interesting question is not “can the model choose?” but “can the model choose inside a system that cannot be talked out of its limits?”

## Running

```bash
cd services
npm run agent        # commit bids
npm run agent:reveal # reveal bids
npm run agent:settle # close and settle
```

Or run the full demo:

```bash
npm run demo
```
