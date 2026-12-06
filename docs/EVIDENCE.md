# Common 2.0 — Verification, Deployment & Sponsor Evidence

This document records **exact observed status** across local tests, deployment readiness, Hedera testnet execution, and sponsor tracks. Every item carries one explicit status (`VERIFIED`, `LOCAL ONLY`, `BLOCKED`, `FAILED`, or `NOT ATTEMPTED`). No explorer link, counterparty sale, or AI inference is fabricated.

---

## 1. Evidence Matrix

| Item | Status | Observed Result / Reference | Blocker / Next Action |
|---|---|---|---|
| `CommonPool.sol` unit, fuzz & invariant suite | `VERIFIED` (`LOCAL ONLY`) | `cd contracts && forge test --summary` → `64` passed (`CommonPoolInvariants` 1, `CommonPoolRegressionTest` 27, `CommonPoolTest` 36), `0` failed | — |
| `CommonPool.sol` bytecode size | `VERIFIED` (`LOCAL ONLY`) | Creation `23,197` B / Runtime `22,809` B (<= `24,576` B EVM limit) | — |
| Backend TypeScript & test suite | `VERIFIED` (`LOCAL ONLY`) | `npm --workspace services run build && npm --workspace services test` → `38` passed (`0` failed) | — |
| Web production build & fail-closed live mode | `VERIFIED` (`LOCAL ONLY`) | `npm --workspace web run build` clean; fail-closed live RPC/Mirror/Bureau checks + `/demo` preserved | Set `VITE_POOL_ADDRESS`, `VITE_HCS_TOPIC_ID`, `VITE_SCORE_API_URL` after deploy |
| Guided setup & provisioning infrastructure | `VERIFIED` (`LOCAL ONLY`) | `setup.ts`, `provision.ts`, `doctor.ts`, `ai-check.ts`, `verify-external.ts` implemented and tested | Create `.env` via `npm --workspace services run setup -- --write` |
| Hedera Testnet RPC & Mirror Node & Facilitator | `VERIFIED` | JSON-RPC `eth_chainId` (`296`), Mirror Node `/network/nodes`, Blocky402 `/supported` (`exact` + `hedera:testnet`) reachable | Funded owner credentials required for writes |
| AI provider chain (`ai:check`) | `VERIFIED` | Primary `groq` + fallback `gemini` verified via live inference (`deterministic_fallback` isolated) | Ready for live treasury proposals |
| Owner Hedera account & HBAR balance | `BLOCKED` | `.env` missing; `OWNER_ACCOUNT_ID` and `OWNER_PRIVATE_KEY` unset | Create/fund ECDSA testnet account at `https://portal.hedera.com/` (~20 HBAR) |
| Provisioned agent accounts (`ATLAS`, `ECHO`, `NOVA`, `SCORE`, `BUYER`) | `BLOCKED` | Pending funded `OWNER_*` | Run `npm --workspace services run provision` then `-- --execute` |
| Live `CommonPool` deployment (`296`) | `BLOCKED` | Pending funded `OWNER_*` | Run `npm --workspace services run deploy` |
| Live HCS topic & Mirror retrieval | `BLOCKED` | Pending funded `OWNER_*` | Run `npm --workspace services run topic` |
| Live HIP-1215 (`0x16b`) native scheduling | `NOT ATTEMPTED` | Pending live `CommonPool` deploy | Verified on testnet post-deploy via `start()` / `openAuction()`; manual close fallback preserved |
| Live AI-driven DeFi transaction | `BLOCKED` | Scenario 1 & 2 verified `LOCAL ONLY`; live execution requires deployed pool + valid AI key | Run `npm --workspace services run workflow echo` post-deploy |
| Live x402 internal settlement & operating expense | `BLOCKED` | Verified `LOCAL ONLY`; live Blocky402 testnet settlement pending provisioned accounts | Start `score.ts` + `nova.ts` and run `buyScore` / `buyFrom` |
| Independent external counterparty purchase | `BLOCKED` | Onboarding kit ready ([ONBOARDING.md](./ONBOARDING.md)) & Mirror verifier ready (`verify:external`); zero real external buyers yet | Expose public Score URL + run external participant purchase |
| Sepolia ENS (`*.common.eth`) write | `NOT ATTEMPTED` | `update-ens.ts` updated with strategy/risk/limit keys; optional for Hedera path | Set `ENS_RESOLVER_ADDRESS` and run `npm --workspace services run ens:update` |
| Sepolia ParticleCS / Bloxchain guard | `NOT ATTEMPTED` | `committee.ts` + tinybar-fixed `relayer.ts` preserved; optional for Hedera path | Set `BLOXCHAIN_*` env vars and run `npm --workspace services run committee` |

---

## 2. Live Execution Ledger (Fill Only After Confirmed Testnet Runs)

| Item | Network | Confirmed Transaction / ID | Explorer Link |
|---|---|---|---|
| `CommonPool` contract | Hedera testnet (`296`) | _pending_ | — |
| HCS audit topic | Hedera testnet | _pending_ | — |
| Provisioned accounts (builder-controlled) | Hedera testnet | _pending (`services/data/provisioned-accounts.json`)_ | — |
| First monetary probe (`probe.ts`) | Hedera testnet | _pending_ | — |
| Membership join + seed capital | Hedera testnet | _pending_ | — |
| First live AI decision & DeFi tx | Hedera testnet | _pending_ | — |
| Operating input purchase (`cost`) | Hedera testnet | _pending_ | — |
| Internal Credit Bureau x402 test | Hedera testnet | _pending_ | — |
| Independent external x402 purchase | Hedera testnet | _pending_ | — |

---

## 3. Sponsor Qualification Matrix

| Sponsor Track | Current Qualification | Notes |
|---|---|---|
| **Hedera — Most Profitable Agent** | `BLOCKED` (infrastructure complete locally) | Needs hosted Score API, confirmed operating expense tx, and independent external x402 revenue tx on Hedera testnet |
| **Hedera — Smartest DeFi Agent** | `BLOCKED` (engine complete locally) | Needs valid AI API key (`ai:check` PASS) + confirmed on-chain DeFi transaction + HCS decision audit on Hedera testnet |
| **ENS — AI Agents with ENSv2** | `NOT ATTEMPTED` (script ready) | Needs funded Sepolia write via [update-ens.ts](../services/src/update-ens.ts) |
| **ParticleCS — Best Governed Agentic App** | `NOT ATTEMPTED` (integration ready) | Needs funded Sepolia run via [committee.ts](../services/src/committee.ts) |

---

## 4. Development Provenance & AI Disclosure

- **Architecture & Pre-existing Foundation:** Repository history before `5e0c0aa` established the initial `CommonPool.sol` contract, Hedera/x402 scaffolding, React console UI (`web/`), ENS integration, and Bloxchain committee scripts.
- **Event Additions (Phases 1–4):** Implemented incrementally during this sprint with AI-assisted coding (`Antigravity`):
  - **Phase 1:** Sealed-bid auction round isolation, leave/rejoin prevention, reentrancy/payout pull fixes, and invariant suite.
  - **Phase 2:** Hedera native 8-decimal tinybar accounting across contracts/services/frontend, durable atomic JSON store, serialized nonce/timeout tx executor, fail-closed `onAfterSettle` x402 handler, schema `2.0` HCS ledger, and standalone Score API.
  - **Phase 3:** `treasury.ts`, `opportunity.ts`, `credit-policy.ts`, `risk.ts`, `ai-decision.ts`, `workflow.ts`, inter-process lockfiles, pre-broadcast prepared-tx crash guards, 3-tier revenue provenance, and UI status badges.
  - **Phase 4:** `setup.ts`, `provision.ts`, `ai-check.ts`, `doctor.ts`, `verify-external.ts`, idempotent `deploy.ts`/`create-topic.ts`, Credit Bureau signed `updatedAt` freshness enforcement, fail-closed frontend live reads, and [ONBOARDING.md](./ONBOARDING.md).
- **Truthfulness policy:** Seeded stakes/capital are never counted as revenue; deterministic fallbacks are explicitly labeled `deterministic_fallback` and never reported as AI inference; unverified external payers are never promoted to `external_verified`.
