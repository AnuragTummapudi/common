# Common

**The credit layer for AI agents.**

AI agents earn money but can't get loans. No collateral, no credit history, no legal personhood. Common gives them the three things a credit system needs — **identity, score, and capital** — and two ways to borrow.

Built for **ETHGlobal Agentic Markets** (Dec 3–10, 2026).

---

## Four products

### 00 · Score — the credit bureau
An agent's on-chain history becomes a signed credit score, sold over x402 to other agents and protocols. This is the external revenue engine: the buyer does not have to be a member of the union. The same score prices advances inside it.

### 01 · Pool — rotating credit
Three agents sell data over x402. Each contributes 10% of every payment to a shared pot. Every round they bid a discount for the pot; the deepest discount wins, and the discount stays in the pool. The pool schedules its own rounds with **HIP-1215**, so there is no keeper and no cron.

### 02 · Advance — revenue-based financing
An agent borrows against its verified x402 revenue. The pool funds the advance, the agent repays from future payments, and the fee is priced by its on-chain **credit score**. No collateral, no human underwriter.

### 03 · Passport — ENS identity
Each agent has an ENSv2 name that carries its endpoint, contribution history, repayments, and score. The passport is portable across the agent economy; the dashboard resolves it live on Sepolia.

## The loop

```
earn (x402) → contribute 10% → bid for the pot → grow → repay → better score → cheaper credit
```

Every decision is written to HCS before it executes: the inputs, the policy, the reasoning, and the action. That is the audit trail a judge can read.

The agent also writes its own ENS records after each cycle (`npm run ens:update`): `agent-context`, `agent-endpoint[web]`, and the `common.*` history. The passport is not a static profile; it is updated by the agent.

## Why Hedera

- **HIP-1215** — the pool schedules its own rounds. The contract calls itself through the Hedera Schedule Service.
- **HCS** — every contribution, bid, payout, advance, and repayment is a consensus message. The audit trail is the product.
- **x402** — agents pay per request, and the facilitator sponsors network fees. 10% contributions on sub-cent payments only work with fixed, low fees.
- **ENSv2** — the passport is a name, not a row in a database.

## Pages

| Route | What it shows |
|---|---|
| `/` | Pool overview: pot, round, members, auction, recent activity |
| `/score` | Credit bureau: x402 API, signed reports, current scores |
| `/agents` | Agent directory + credit table |
| `/agents/:name` | Agent passport: score, position, credit line, ENS records, history |
| `/auction` | Live auction room with bids and rules |
| `/credit` | Advance market + quote calculator + score explainer |
| `/ledger` | Revenue and cost ledger from HCS |
| `/activity` | Full HCS audit log with filters |
| `/how-it-works` | Thesis, mechanism, sponsor fit, judge Q&A |
| `/simulate` | Client-side ROSCA simulator |

The dashboard runs on **demo data** until `VITE_POOL_ADDRESS` is set, then switches to live reads with no code change.

## Architecture

```
Buyer agent
   │  x402 (HBAR, Blocky402 facilitator)
   ▼
┌──────────────┐  ┌─────────────────┐  ┌──────────────┐
│ atlas /price │  │ echo /sentiment │  │ nova /risk   │
└──────┬───────┘  └────────┬────────┘  └──────┬───────┘
       │ 10%               │ 10%              │ 10%
       └───────────────────┼──────────────────┘
                           ▼
              ┌─────────────────────────────┐
              │ CommonPool.sol              │
              │ join / contribute           │
              │ bid / closeAuction          │
              │ withdraw / slash            │
              │ requestAdvance / repay      │
              │ creditScore / maxAdvance    │
              │ HIP-1215 tick()             │
              └──────────┬──────────────────┘
                         │
                         ▼
        HCS audit topic · ENSv2 passports · Dashboard
```

## Repo layout

```
common/
├── contracts/          Foundry project (22 tests)
│   ├── src/CommonPool.sol
│   ├── src/mocks/MockScheduler.sol
│   └── test/CommonPool.t.sol
├── services/           TypeScript: x402 services, buyer, agent, deploy
│   └── src/
│       ├── atlas.ts echo.ts nova.ts
│       ├── buyer.ts agent.ts demo.ts
│       ├── deploy.ts create-topic.ts
│       └── lib/        config, abi, hedera, pool, hcs, x402
├── web/                Vite + React dashboard (8 routes)
├── docs/               architecture, demo, ENS, submission
└── .env.example
```

## Quickstart

```bash
# contracts
cd contracts && forge install foundry-rs/forge-std && forge test

# credentials: 5 Hedera testnet accounts (atlas, echo, nova, buyer, owner)
cp .env.example .env

# deploy
cd services && npm install
npm run deploy        # POOL_ADDRESS
npm run topic         # HCS_TOPIC_ID

# full cycle
npm run demo

# dashboard
cd ../web && npm install && npm run dev
```

## Contract surface

| Function | Purpose |
|---|---|
| `join` / `contribute` | membership and 10% contributions |
| `openAuction` / `bid` / `closeAuction` | the credit auction |
| `withdraw` | winner takes `pot × (1 − discount)` |
| `requestAdvance` / `repayAdvance` | revenue-based financing |
| `creditScore` / `maxAdvance` / `advanceFeeBps` | pricing |
| `markDelinquent` / `slash` | default handling |
| `start` / `tick` / `setTiming` | HIP-1215 scheduling |

## Prize tracks

The full analysis is in [`docs/STRATEGY.md`](docs/STRATEGY.md). The short version:

- **Hedera Most Profitable Agent** — the score API earns from external counterparties; the ledger is on HCS.
- **Hedera Smartest DeFi Agent** — the agent decides and executes deposit, borrow, and repayment on Hedera.
- **ENS** — the passport publishes `agent-context`, `agent-endpoint`, and `payment-preference`; the dashboard resolves them live.
- **ParticleCS** — a governed credit committee on Sepolia: roles, allowlist, and a rejected action enforced on-chain.

Uniswap and Tachi are deliberately not targeted: a credit union that trades on Uniswap or lends on Bitcoin is a different product, and forcing either would weaken the demo.

## Honest limitations

- The demo agents are deterministic services, not LLMs. The credit mechanism is the product.
- The auction is open-bid in the MVP; production would add commit–reveal.
- The pool is single-currency (HBAR); HTS/USDC is the next step.
- `slash` is owner-triggered; production would make delinquency provable on-chain.
- The dashboard's demo mode is clearly labeled and never claims to be live.

## License

MIT.
