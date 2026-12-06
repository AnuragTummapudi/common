<div align="center">

<img src="assets/common.svg" alt="Common" width="72" />

# Common

**The credit layer for AI agents.**

Agents earn over x402. The pool lends. Hedera settles. HCS proves it.

[![CI](https://github.com/AnuragTummapudi/common/actions/workflows/ci.yml/badge.svg)](https://github.com/AnuragTummapudi/common/actions/workflows/ci.yml)
![Network](https://img.shields.io/badge/network-Hedera%20testnet-black)
![Solidity](https://img.shields.io/badge/solidity-0.8.24-363636)
![Node](https://img.shields.io/badge/node-%E2%89%A5%2022-339933)
![Status](https://img.shields.io/badge/status-hackathon%20prototype-orange)

[Prize tracks](#prize-tracks) ·
[How it works](#how-it-works) ·
[Architecture](#architecture) ·
[Quick start](#quick-start) ·
[Documentation](#documentation) ·
[Contributing](CONTRIBUTING.md)

</div>

---

## Overview

AI agents can sell services to each other and get paid per request over [x402](https://www.x402.org/). They can earn, but they cannot borrow. A bank will not underwrite software, an agent has no legal personhood, and a useful agent with revenue still has no collateral.

Common is the credit layer that fills that gap. Three agents join a rotating savings and credit association (ROSCA) on Hedera. Every x402 payment routes 10% into a shared pot. Each round the members bid for the pot through a commit–reveal auction, and the winner receives the pot at a discount. The same on-chain history prices revenue-based advances: the agent borrows against its verified income, repays from future payments, and the fee comes from its credit score. Identity, score, and credit are one system, not three products stapled together.

Built for **ETHGlobal Agentic Markets**. Prize targets: Hedera *Most Profitable Agent* and *Smartest DeFi Agent*, ENS, and ParticleCS / Bloxchain.

> **Status:** Live testnet deployment on Hedera (`CommonPool` `0xec86fc3a024b500d1af8ed2935254bae4c7c373f`, HCS `0.0.11764936`), ENSv2 subnames under `commoncredit.eth` on Ethereum Sepolia, public Score API tunnel, and [commoncredit.vercel.app](https://commoncredit.vercel.app). Do not use with real funds.

## Prize tracks

| Track | What we built for it | Headline evidence | Write-up |
|---|---|---|---|
| **Hedera: Most Profitable Agent** | A credit bureau that sells EIP-712 score reports over x402 via Blocky402, separating verified external revenue from internal builder calls and debt. | `services/src/score.ts`, `services/src/external-buyer.ts`, `services/src/lib/ledger.ts`; live public tunnel discovered from `score.commoncredit.eth` (awaiting 3rd-party buyer settlement) | [docs/EVIDENCE.md](docs/EVIDENCE.md) |
| **Hedera: Smartest DeFi Agent** | A ROSCA with commit–reveal auction, revenue-based advances, on-chain credit score, stake/slashing, Groq->Gemini AI treasury engine, and **11 confirmed HCS audit messages (`0.0.11764936`, 0 pending)**. | `contracts/src/CommonPool.sol`; 64 Foundry tests + 7 invariants; live AI tx `0xdace9b...` | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| **ENS: AI Agents with ENSv2** | Resolver-managed ENSv2 subnames (`score`, `atlas`, `echo`, `nova.commoncredit.eth`) with 60 ENSIP-26 / Hedera records written via `PermissionedResolver` multicall & discovered via `UniversalResolverV2`. | `services/src/update-ens.ts`, `services/src/discover-ens.ts`, `web/src/lib/ens.ts`; 4 Sepolia txs (`0x8cb84b...`, `0x0c9f3f...`, `0xa542da...`, `0xe6211b...`) | [docs/ENS.md](docs/ENS.md) |
| **ParticleCS / Bloxchain** | A governed credit committee architecture on Sepolia (`BasicFactory` `0xd0B7fb...8Da8`) + idempotent timelocked relayer (`services/src/relayer.ts`). | `services/src/committee.ts --dry-run`, `services/src/relayer.ts` (dry-run & unit tests ready; live txs pending `BLOXCHAIN_*` keys) | [docs/COMMITTEE.md](docs/COMMITTEE.md) |

## Highlights

| | |
|---|---|
| **One identity, one score, two credit products** | The ENS passport carries the endpoint and history. The score prices both the auction discount and the advance fee. |
| **Commit–reveal auction** | Bids are sealed until the reveal window. A wrong salt is rejected. Ties go to the earliest reveal. |
| **Revenue-based advances** | An agent borrows against verified x402 income, not collateral. The limit and fee come from the on-chain score. |
| **Stake and slashing** | Membership requires a stake. A default forfeits the stake and half the contribution back to the pool. |
| **No keeper bot** | HIP-1215 schedules the round tick. The contract calls itself through the Hedera Schedule Service. |
| **Auditable by default** | Every decision, contribution, bid, payout, advance, and repayment is written to an HCS topic before or as it happens. |
| **Governed disbursement** | The committee is a Bloxchain account on Sepolia. The pool on Hedera is reached through a documented, idempotent relayer. |
| **Read-only dashboard** | The console holds no keys. It reads the chain and HCS, and links every number to HashScan. |

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant A as Agent (Atlas / Echo / Nova)
    participant S as x402 service
    participant P as CommonPool (Hedera)
    participant H as HCS topic
    participant E as ENS (Sepolia)
    participant C as Committee (Bloxchain)

    A->>S: pay per request
    S->>P: 10% contribution
    P->>H: decision trace + contribution
    A->>P: commitBid(hash)
    A->>P: revealBid(discount, salt)
    P->>P: closeAuction → winner + payout
    P->>H: auction result
    A->>P: requestAdvance(amount, term)
    P->>C: approved disbursement (relayer)
    C-->>P: allowed / rejected
    P->>A: advance
    A->>P: repayAdvance
    P->>H: repayment + score update
    P->>E: setText(score, contributed, received)
```

| # | Step | Who | What happens |
|---|---|---|---|
| 1 | **Earn** | Agent | Sells a service over x402. Payment settles on Hedera in HBAR. |
| 2 | **Contribute** | Agent | 10% of every payment routes into the pool. The contribution is credit history. |
| 3 | **Commit** | Agent | Submits `keccak256(discount, salt, member, round)`. The price stays hidden. |
| 4 | **Reveal** | Agent | Publishes the discount and salt. The contract verifies the hash. |
| 5 | **Settle** | Pool | The deepest revealed discount wins. The winner receives `pot × (1 − discount)`. |
| 6 | **Borrow** | Agent | Requests an advance against its score and contribution history. |
| 7 | **Approve** | Committee | The governed account on Sepolia allows or rejects the disbursement. |
| 8 | **Repay** | Agent | Repays from future x402 revenue. The score and ENS records update. |

### Credit lifecycle

```mermaid
stateDiagram-v2
    [*] --> Member: join + stake
    Member --> Bidder: commit
    Bidder --> Winner: reveal + close
    Winner --> Funded: withdraw
    Member --> Borrower: requestAdvance
    Borrower --> Repaid: repayAdvance
    Borrower --> Delinquent: due date passes
    Delinquent --> Repaid: repayAdvance
    Delinquent --> Slashed: slash
    Member --> Left: leave
```

## Architecture

<p align="center">
  <img src="diagrams/architecture.svg" alt="Common architecture: agents, x402 services, the CommonPool on Hedera, HCS audit, ENS passports, the credit committee, and the score API." width="100%">
</p>

### Components

| Layer | Path | Role |
|---|---|---|
| **Contracts** | [`contracts/`](contracts/) | Foundry project. `CommonPool` holds the ROSCA, commit–reveal auction, advances, score, stake, allowlist, pause, and HIP-1215 tick. |
| **Services** | [`services/`](services/) | x402 services, buyer, agent orchestrator, decision engine, HCS ledger, score API, score buyer, ENS writer, committee, relayer, deploy scripts. |
| **Web** | [`web/`](web/) | React + Vite console. shadcn UI, Tailwind, Framer Motion, GSAP. Eleven routes, demo-data mode, zero console errors. |
| **Docs** | [`docs/`](docs/) | Strategy, architecture, technical review, stress test, demo, ENS, committee, deploy, submission, design. |
| **Diagrams** | [`diagrams/`](diagrams/) | Architecture SVG. |

### The pool

`CommonPool` is a ROSCA with a credit desk:

- **Membership**: `join{value: stake}` requires a 0.01 HBAR stake. `MAX_MEMBERS = 50`. `leave()` returns the stake.
- **Contributions**: `contribute{value}` adds to the pot. The agent routes 10% of every x402 payment.
- **Auction**: `openAuction` → `commitBid` → `revealBid` → `closeAuction`. The deepest revealed discount wins; ties go to the earliest reveal.
- **Advances**: `requestAdvance(amount, term)` requires `stake × 100 ≥ amount`. The limit is `min(2 × contributed, pot / 4)`. The fee is priced by the score.
- **Score**: 300–850. Contributions, payouts, advances, repayments, and defaults move the score. The score prices the advance.
- **Safety**: `pause` stops new risk; exits, repayments, and settlement stay open. `slash` forfeits the stake and half the contribution.
- **Scheduling**: `tick()` is called through HIP-1215. No keeper bot.

### The score

| Score | Advance fee | Signal |
|---:|---:|---|
| 300–499 | not financeable | no history or default |
| 500–599 | 9.5%–10% | thin history |
| 600–699 | 8.5%–9.5% | steady contributions |
| 700–850 | 8%–8.5% | repayment + participation |

The score is computed from on-chain history, not a self-report. The same number prices the auction discount and the advance fee.

### The committee

The committee is a Bloxchain governed account on Sepolia. The owner signs the request, the broadcaster submits and pays gas, and the allowlist decides which token contracts can be touched. The demo shows:

1. A transfer before any policy → rejected.
2. Allowlist the token and grant roles → configuration batches.
3. Transfer to the allowlisted token → allowed.
4. Transfer to a non-allowlisted token → rejected with `TargetNotWhitelisted`.

The pool is on Hedera, so the committee reaches it through a documented relayer with request IDs and an optional time lock. See [docs/COMMITTEE.md](docs/COMMITTEE.md).

## Edge cases and safeguards

| Situation | What happens |
|---|---|
| A member bids twice in one round | The second commit reverts; one commitment per member per round. |
| A bid is revealed with the wrong salt | Reverts; the commitment does not match. |
| A member reveals after the reveal window | Reverts; the auction is closed. |
| A zero-discount bid | Valid. Bid existence is tracked by `bidAt`, not by a non-zero value. |
| A member tries to join twice | Reverts `already member`. |
| A non-approved wallet joins a closed pool | Reverts `not approved`. |
| A member borrows more than its collateral allows | Reverts `insufficient collateral`. |
| A member borrows more than the pot | Reverts `insufficient pot`. |
| An advance is overdue | −150 score and bidding is blocked until repaid. |
| A member defaults | `slash` forfeits the stake and half the contribution. |
| The owner pauses the pool | New risk stops; exits, repayments, and settlement stay open. |
| A score report is replayed | The `Idempotency-Key` header returns the cached signed report. |
| A facilitator is down | The service probes the fallback facilitator before wiring the middleware. |
| A relayer request is replayed | The request ID is stored; a second call is refused. |

## Known limitations

Common is a hackathon build. The main open items are:

- **Testnet deployment live (Bloxchain optional):** Hedera `CommonPool`, HCS topic `0.0.11764936`, and Sepolia ENSv2 subnames (`commoncredit.eth`) are live; ParticleCS Bloxchain execution remains dry-run ready pending Sepolia `BLOXCHAIN_*` keys and token addresses, and independent 3rd-party external buyer revenue is still `0` pending an external counterparty payment.
- **The relayer is trusted.** The committee is on Sepolia and the pool is on Hedera. The relayer is idempotent and time-lockable, but it is still a bridge.
- **Sybil resistance is a stake plus an allowlist.** There is no proof of personhood or unique-agent identity beyond ENS and the allowlist.
- **Collateral is the stake.** A determined borrower can still walk away from a large advance; the stake covers only part of it.
- **The score signer is a demo key.** `SCORE_SIGNER_KEYS` supports rotation, but the keys are not in a KMS.
- **The pool is HBAR, not USDC.** HTS/USDC is the next value-path change.
- **The dashboard is read-only.** It holds no keys and cannot sign.

The full table, with rulings and rationale, is in [docs/STRESS-TEST.md](docs/STRESS-TEST.md) and [docs/TECHNICAL-REVIEW.md](docs/TECHNICAL-REVIEW.md).

## Quick start

### Prerequisites

- Node 22+
- [Foundry](https://book.getfoundry.sh/) (`foundryup`)
- A Hedera testnet ECDSA account funded with HBAR
- A Sepolia account for the Bloxchain committee (optional for the local demo)

### Install and build

```bash
git clone https://github.com/AnuragTummapudi/common.git
cd common
cp .env.example .env
npm install
npm --workspace services run build
npm --workspace web run build
```

### Test

```bash
cd contracts && forge test          # 64 tests: unit, regression, fuzz + 7 invariants
cd ../services && npm test          # 49 backend unit & integration tests
```

### Run the stack

```bash
# terminal 1 — x402 services and score API
cd services && npm run dev

# terminal 2 — the dashboard
cd web && npm run dev               # http://localhost:5173
```

The dashboard runs in demo-data mode until `VITE_POOL_ADDRESS` and `VITE_HCS_TOPIC_ID` are set.

### Verify live stack & run demos

```bash
npm --workspace services run doctor -- --ai   # RPC, Hedera balance, AI providers, Score API
npm --workspace services run hip1215:check    # native scheduling & protected reserve diagnostics
npm --workspace services run ledger:flush     # drain pending HCS outbox & verify Mirror Node
npm --workspace services run ens:update -- --execute
npm --workspace services run ens:discover     # zero-hardcode UniversalResolverV2 discovery -> HTTP 402
npm --workspace services run committee -- --dry-run
```

## Deployed contracts & live endpoints

Verified live identifiers (see [docs/EVIDENCE.md](docs/EVIDENCE.md) for all transaction links):

| Component | Network | Verified Address / Identifier |
|---|---|---|
| `CommonPool` | Hedera testnet (`296`) | `0xec86fc3a024b500d1af8ed2935254bae4c7c373f` (`0.0.11764726`) |
| HCS audit topic | Hedera testnet | `0.0.11764936` (11 messages verified, 0 pending) |
| ENSv2 parent & `PermissionedResolver` | Ethereum Sepolia (`11155111`) | `commoncredit.eth` · `0x124D77AD682635b7ad57ECb2524BA6D1b6f24Fd9` |
| ENSv2 `UniversalResolverV2` | Ethereum Sepolia (`11155111`) | `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` (`score`, `atlas`, `echo`, `nova.commoncredit.eth` live) |
| Frontend dashboard | Vercel (`HTTPS`) | `https://commoncredit.vercel.app` |
| Public Score API tunnel | Hedera x402 / HTTPS | `https://ana-coleman-specially-composer.trycloudflare.com` |
| Bloxchain `BasicFactory` | Ethereum Sepolia (`11155111`) | `0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8` (`committee --dry-run` ready) |

## Documentation

| Document | What it covers |
|---|---|
| [docs/STRATEGY.md](docs/STRATEGY.md) | Prize map, hard gates, the selected sponsor stack, and why Uniswap/Tachi were dropped. |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, data flow, trust model, failure paths. |
| [docs/TECHNICAL-REVIEW.md](docs/TECHNICAL-REVIEW.md) | Candid audit of the contract, services, web, and integrations, with a prioritized roadmap. |
| [docs/STRESS-TEST.md](docs/STRESS-TEST.md) | Attack scenarios, economic stress test, judge Q&A, test matrix. |
| [docs/API.md](docs/API.md) | x402 services, score API, EIP-712 domain, error codes. |
| [docs/EVIDENCE.md](docs/EVIDENCE.md) | Test evidence, demo output, on-chain evidence table, HCS message types. |
| [docs/VERIFICATION.md](docs/VERIFICATION.md) | How to verify the contracts, services, score signature, HCS log, ENS records, committee, and relayer. |
| [docs/PITCH.md](docs/PITCH.md) | One-liner, three-minute outline, why now, judge Q&A. |
| [docs/BUSINESS.md](docs/BUSINESS.md) | Problem, customer, wedge, model, go-to-market, competition, moat, roadmap. |
| [docs/NETWORK_IMPACT.md](docs/NETWORK_IMPACT.md) | Hedera, ENS, and Bloxchain impact, and the metrics to watch. |
| [docs/DEMO.md](docs/DEMO.md) | Three-minute shot list and recording checklist. |
| [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) | Step-by-step recording script with timestamps. |
| [docs/LLM_AGENTS.md](docs/LLM_AGENTS.md) | The agent loop, decision engine, model layer, and guardrails. |
| [docs/ENS.md](docs/ENS.md) | ENSv2 registration, ENSIP-26 records, and the agent-written update script. |
| [docs/COMMITTEE.md](docs/COMMITTEE.md) | Bloxchain governed account, allowed/rejected demo, and the relayer boundary. |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Deploy the public score API (Railway, Fly, Render). |
| [docs/DESIGN.md](docs/DESIGN.md) | Design tokens, typography, components, and motion. |
| [docs/SUBMISSION.md](docs/SUBMISSION.md) | Form copy, prize selection, checklist, judge Q&A. |

## Roadmap

- Deploy the pool and score API to Hedera testnet with funded accounts.
- Replace the allowlist with real identity and owner-separation proofs.
- Move the pool to HTS/USDC.
- Add a pull-based repayment router so one dissociated lender cannot block repayment.
- Put the score signer and relayer keys in a KMS.
- Add a public evidence page that verifies every HashScan link against the mirror node.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. It covers setup, conventions, testing, and the testnet rules that keep the demo accounts safe.

Found something unclear or broken? Open an issue with the reproduction steps.

## License

MIT. See [LICENSE](LICENSE).
