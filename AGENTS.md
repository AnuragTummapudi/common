# Working brief for coding agents

This file is for an agent picking up the repo. Read it before changing code.

## Repo map

| Path | What it is |
|---|---|
| `contracts/` | Foundry project. `CommonPool.sol`, tests, deploy script. |
| `services/` | TypeScript services: x402, agent, score, HCS, ENS, committee, relayer. |
| `web/` | React + Vite console. shadcn UI, Tailwind, Framer Motion, GSAP. |
| `docs/` | Strategy, architecture, review, stress test, demo, ENS, committee, deploy, submission, design. |
| `diagrams/` | Architecture SVG. |

## Commands

```bash
# contracts
cd contracts && forge test

# services
cd services && npm run build && npm test

# web
cd web && npm run build && npm run dev

# full demo
cd services && npm run demo
```

## Conventions

- TypeScript strict. No `any` unless the boundary is external.
- Contract changes need a test.
- Service changes need a typecheck.
- Web changes need a build and a route check.
- Commit messages are plain and specific. No brand names, no design-blog language.
- Do not commit `.env`, keys, `services/data/`, or `node_modules/`.

## Testnet gotchas

- Hedera testnet chain id is `296`.
- HBAR has 18 decimals in the EVM; HCS amounts are tinybar (8 decimals).
- The facilitator is selected at boot; a provider outage falls back.
- The committee is on Sepolia; the pool is on Hedera. The relayer is the bridge.
- HIP-1215 schedules the tick; do not add a keeper bot.
- `pool.round()` inside a `commitBid` argument is evaluated as the next call and breaks `expectRevert`. Compute the commitment first.

## Where the truth lives

- Contract behavior: `contracts/src/CommonPool.sol` and `contracts/test/`.
- Service behavior: `services/src/`.
- Dashboard behavior: `web/src/`.
- Claims: `docs/`. If a claim is not backed by a file or a command, fix the claim.

## What not to do

- Do not invent deployed addresses.
- Do not claim an external buyer before one has paid.
- Do not claim an audit.
- Do not add a dependency without checking `package.json`.
- Do not rewrite the design system without a reason.
