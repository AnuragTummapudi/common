# Common 2.0 — Verification & Sponsor Evidence

This document separates **verified local functionality** from **confirmed Hedera/Sepolia testnet actions** and **pending deployment steps**. No explorer link, payment, or audit is claimed before execution.

---

## 1. Verified Local Functionality

### Smart Contracts (`contracts/`)
- Formatter & compiler: `cd contracts && forge fmt --check && forge build` (exit code `0`)
- Runtime bytecode size: `CommonPool.json` creation bytecode `23,197` bytes; deployed runtime bytecode `22,809` bytes (within EVM `24,576`-byte limit)
- Test suite (`cd contracts && forge test --summary`): **64 passed, 0 failed, 0 skipped**
  - `CommonPoolInvariants`: `1 passed` (7 protocol invariants across 128 runs / 5,120 calls / 0 reverts)
  - `CommonPoolRegressionTest`: `27 passed`
  - `CommonPoolTest`: `36 passed` (512 fuzz runs per fuzz test)

### Services & Autonomous Credit Engine (`services/`)
- TypeScript strict build: `npm --workspace services run build` (exit code `0`)
- Test suite (`npm --workspace services test`): **34 passed, 0 failed, 0 skipped** covering:
  - Monetary conversion & tinybar/weibar boundaries (`units.test.ts`, `6` tests)
  - Serialized wallet locks, simulation, receipt event decoding, and prepared/pending crash recovery (`transactions.test.ts`, `5` tests)
  - x402 deduplication, 3-tier revenue classification (`external_verified`, `external_unverified`, `internal_revenue`), cumulative contributions, and settlement recovery (`revenue.test.ts`, `3` tests)
  - Standalone Score API startup, x402 auth/400 cancellation, composite idempotency binding, `/issuers`, `/ready`, `/decisions`, `/treasury` (`score-api.test.ts`, `2` tests)
  - Auction salt crash/restart recovery & HCS outbox durable flush (`orchestrator-ledger.test.ts`, `3` tests)
  - Decision policy (`decision.test.ts`, `6` tests)
  - Autonomous Credit & Treasury Engine (`credit-engine.test.ts`, `9` tests):
    - Self-funded profitable opportunity (no unnecessary borrow)
    - Shortfall-funded profitable opportunity (borrows exact shortage only) + automated repayment & contribution + duplicate opportunity guard
    - Deterministic rejection of unprofitable, low-credit, illiquid, delinquent, excessive-cost, and expired opportunities
    - AI schema rejection (malformed output, forbidden `to`/`calldata` keys), over-borrowing guardrail block, prompt-injection sanitization, provider-failure fallback labeling (`deterministic_fallback`)
    - Differentiated strategy divergence across `atlas` (`conservative`), `echo` (`growth`), and `nova` (`opportunistic`)
    - Thin-file `insufficient_history` classification (`repaymentReliabilityBps: null`) and non-fabricated revenue classification
    - Partial repayment, unpaid contribution carry-forward, reserve protection, and restart-idempotent allocation

### Web Console (`web/`)
- Production build: `npm --workspace web run build` (exit code `0`)
- Displays explicit `Live` vs `Simulated` vs `Failed` status badges, strategy tags (`conservative`, `growth`, `opportunistic`), AI/fallback decision trail, 3-tier revenue provenance (`verified external`, `unverified external`, `internal builder`), and signed vs supplementary Credit Bureau fields without adding routes or redesigning landing page.

---

## 2. Confirmed Testnet Actions

**None recorded yet (`UNVERIFIED` live execution in this workspace).**

Read-only network preflight from local environment:
- `https://testnet.hashio.io/api` (`eth_chainId`): HTTP `200`
- `https://testnet.mirrornode.hedera.com/api/v1/network/nodes?limit=1`: HTTP `200`
- `https://api.testnet.blocky402.com/supported`: HTTP `200`
- `npm --workspace services run probe`: Stopped cleanly with `Missing POOL_ADDRESS` because `.env` and funded testnet keys are not configured in this environment.

| Item | Network | Status | Explorer Link |
|---|---|---|---|
| `CommonPool` contract | Hedera testnet (`296`) | Pending deployment | — |
| HCS audit topic | Hedera testnet | Pending creation (`npm run topic`) | — |
| Testnet probe tx | Hedera testnet | Pending `.env` + funded accounts | — |
| Score sale (`x402`) | Hedera testnet | Pending deployed pool + facilitator run | — |
| ENS records (`*.common.eth`) | Ethereum Sepolia | Pending `ENS_RESOLVER_ADDRESS` | — |
| ParticleCS / Bloxchain guard | Ethereum Sepolia | Pending funded Sepolia keys | — |

---

## 3. Pending Actions for Live Deployment

1. Create `.env` from [.env.example](../.env.example) with Hedera ECDSA testnet accounts (`OWNER`, `SCORE`, `ATLAS`, `ECHO`, `NOVA`, `BUYER`, and optionally `EXTERNAL_BUYER` + `VERIFIED_EXTERNAL_PAYERS`) and an AI provider key (`OPENAI_API_KEY` or `GEMINI_API_KEY` or valid `ANTHROPIC_API_KEY`).
2. Fund Hedera testnet accounts with testnet HBAR (recommended: `OWNER` >= 15 HBAR for deploy + `SCHEDULER_FUNDING_HBAR=10` + `start()`, member agents >= 2 HBAR each for stakes/advances/contributions, `BUYER`/`EXTERNAL_BUYER` >= 1 HBAR).
3. Run:
   - `npm --workspace services run topic` → set `HCS_TOPIC_ID`
   - `npm --workspace services run deploy` → set `POOL_ADDRESS` & `VITE_POOL_ADDRESS`
   - `PROBE_EXECUTE=1 npm --workspace services run probe` → verify Hedera tinybar/weibar probe live
   - `npm --workspace services run build && npm --workspace services run start:score` → host public Score API (`SCORE_URL`)
   - `npm --workspace services run workflow echo` / `npm --workspace services run demo` → execute live workflow & capture HashScan links.

---

## 4. Sponsor Qualification Matrix

| Track | Readiness | What Is Implemented | Remaining Requirement for Qualification |
|---|---|---|---|
| **Hedera — Most Profitable Agent** | Locally complete / Live pending | 3-tier revenue provenance (`external_verified`, `external_unverified`, `internal_revenue`), real operating expenses (`operating_expense` + `financing_fee`), standalone x402 Credit Bureau API (`score.ts` + `Dockerfile`), HCS schema `2.0` outbox | Public hosting + real external counterparty settlement tx on Hedera testnet |
| **Hedera — Smartest DeFi Agent** | Locally complete / Live pending | Treasury engine (`treasury.ts`), opportunity-based shortfall borrowing (`opportunity.ts`), AI proposal + schema validation + deterministic guardrails (`ai-decision.ts`, `risk.ts`), differentiated strategies (`atlas`/`echo`/`nova`), automatic repayment allocation (`credit-policy.ts`) | Live AI provider run + confirmed `CommonPool` transactions on HashScan |
| **ENS — Best Integration with ENSv2** | Ready / Live pending | [update-ens.ts](../services/src/update-ens.ts) publishes agent identity, endpoint, score, strategy, risk classification, and off-chain limit to `*.common.eth` | Funded Sepolia `ENS_RESOLVER_ADDRESS` write tx |
| **ParticleCS — Best Governed Agentic App** | Ready / Live pending | [committee.ts](../services/src/committee.ts) + [relayer.ts](../services/src/relayer.ts) (fixed tinybar sync) integrate `@bloxchain/sdk` `GuardController` allowlists & meta-tx governance | Live Sepolia `npm --workspace services run committee` execution |
