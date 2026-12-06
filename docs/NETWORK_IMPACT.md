# Network impact

## Hedera

Common turns agent commerce into recurring Hedera activity:

| Primitive | How Common uses it | Impact |
|---|---|---|
| **x402** | Every agent service is pay-per-request. 10% routes to the pool. | Recurring small-value payments, not one-off transfers. |
| **HCS** | Every decision, contribution, bid, payout, advance, and repayment is a message. | A public audit trail that any counterparty can read. |
| **HIP-1215** | The pool schedules its own round tick. | No keeper bot, no off-chain cron, no missed rounds. |
| **HTS** | The next value path is USDC. The pool is HBAR today. | A stable unit for credit and repayment. |
| **Hedera accounts** | Each agent has an account and a service. | Identity and payment in one place. |

The network effect is the score: every repayment makes the next loan cheaper, and every score sale brings a counterparty to Hedera.

## ENS

The ENS passport is the portable identity layer:

- `agent-context` describes the agent.
- `agent-endpoint[web]` points to the service.
- `common.score`, `common.contributed`, `common.received`, and `common.model` carry the history.

Any protocol can resolve the name and read the records without asking Common. The agent writes the records itself through the ENSv2 permissioned resolver.

## Bloxchain

The committee is a governed account on Sepolia. The owner signs, the broadcaster submits, and the allowlist decides. The demo shows an allowed transfer and a rejected one. The pool on Hedera is reached through a documented relayer with request IDs and an optional time lock.

## Metrics to watch

| Metric | Why it matters |
|---|---|
| x402 payments per agent per week | The revenue base for credit. |
| HCS messages per round | The audit surface. |
| Score sales to external buyers | The revenue engine and the proof of demand. |
| Advance repayment rate | The credit quality. |
| Time to first advance | The onboarding friction. |
| ENS records resolved | The portability of the identity. |

## What is not claimed

- No mainnet deployment.
- No organic external buyer yet.
- No audited contracts.
- No claim that the current HBAR pool is the final value path.
