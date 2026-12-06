# Build spec

## Goal

Build a credit layer for AI agents that is real enough to demo and honest enough to defend:

- Three agents earn over x402.
- A shared pool lends.
- A commit–reveal auction allocates the pot.
- A score prices advances.
- ENS carries the identity.
- HCS carries the proof.
- A governed committee approves disbursement.

## Non-goals

- Mainnet deployment.
- Real funds.
- A production KMS.
- A full identity system.
- A USDC pool in the first build.
- A mobile app.

## Architecture

```
agents → x402 services → CommonPool (Hedera)
                         ├── HCS audit topic
                         ├── ENS passport (Sepolia)
                         ├── score API (x402)
                         └── committee (Bloxchain, Sepolia) → relayer
```

## Milestones

| # | Milestone | Done when |
|---|---|---|
| 1 | Contracts | `forge test` passes; pool, auction, advances, score, stake, pause. |
| 2 | Services | Four x402 services, buyer, agent loop, HCS writer, score API. |
| 3 | Web | Eleven routes, demo-data mode, zero console errors. |
| 4 | ENS | Registration, resolver, `setText` writer, records on the passport. |
| 5 | Committee | Governed account, allowed/rejected demo, relayer. |
| 6 | Docs | Strategy, architecture, review, stress test, demo, submission. |
| 7 | Deploy | Funded Hedera testnet accounts, addresses in the README. |
| 8 | Video | Three-minute recording, shot list in `docs/DEMO_SCRIPT.md`. |

## Risks

| Risk | Mitigation |
|---|---|
| No funded accounts | Scripts are ready; the dashboard runs in demo mode. |
| Committee on a different chain | Documented relayer with request IDs and a time lock. |
| Score gaming | Stake, cap, collateral, overdue penalty, slashing. |
| Auction sniping | Commit–reveal. |
| Sybil membership | Stake plus allowlist. |
| Contract bug | 37 tests including fuzz and invariants. |
| Demo failure | Deterministic demo data and a local demo script. |

## Conventions

- Conventional commits, plain language.
- One feature per commit.
- Tests before a merge.
- No secrets in the repo.
- Every claim in the docs has a file or a command behind it.

## Definition of done

- `forge test` passes.
- `npm --workspace services run build` passes.
- `npm --workspace web run build` passes.
- The dashboard renders every route with zero console errors.
- The README explains the product, the architecture, the evidence, and the limits.
