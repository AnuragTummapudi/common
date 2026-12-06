# Common 2.0 — Verification, Deployment & Sponsor Evidence

This document records **exact observed status** across local tests, Phase 4B live Hedera testnet execution, and sponsor tracks. Only verified on-chain identifiers and observed outputs are listed.

---

## 1. Confirmed Live Testnet Ledger (`hedera:testnet`, Chain ID `296`)

| Item | Network | Confirmed Identifier / Value | Explorer Link / Status |
|---|---|---|---|
| **Deployer / Owner** | Hedera testnet | `0.0.6913447` (`0x592A84e915310Dd193c16624837A5ed8554344dd`) | `https://hashscan.io/testnet/account/0.0.6913447` (`VERIFIED`) |
| **`CommonPool` Contract** | Hedera testnet | `0.0.11764726` (`0xec86fc3a024b500d1af8ed2935254bae4c7c373f`) | `https://hashscan.io/testnet/contract/0xec86fc3a024b500d1af8ed2935254bae4c7c373f` (`VERIFIED`) |
| **Deploy Transaction** | Hedera testnet | `0x9acacbbfe47441e3ed1d0a58cfe130c82201e575e6058dc729311f61c92931ac` | `https://hashscan.io/testnet/transaction/0x9acacbbfe47441e3ed1d0a58cfe130c82201e575e6058dc729311f61c92931ac` (`VERIFIED`) |
| **Monetary Probe (`contribute` 0.001 HBAR)** | Hedera testnet | `potDelta=100000 tinybars`, `rpcDelta=1000000000000000 weibars` | `https://hashscan.io/testnet/transaction/0xc47aceaf2eadeb1d371766247935c48e92b822a8ebf377a3957f40710734701e` (`VERIFIED`) |
| **Provisioned `atlas`** (builder-controlled) | Hedera testnet | `0.0.11764698` (`0x7e27237B5049feEEb5c76fb13808E5a5b062b7f3`) | `https://hashscan.io/testnet/transaction/0x4726d7bdf18f41ba89f9c1e81d99a21b35988cf0f8d07f4926fcb4d078c0f56e` (`VERIFIED`) |
| **Provisioned `echo`** (builder-controlled) | Hedera testnet | `0.0.11764700` (`0x1377EAF025594654f5Fd4cA3cb37886E26936d12`) | `https://hashscan.io/testnet/transaction/0x5f1f64c873bd13ae0aeaa757d8dc788ef85fff01c9e455185103c4ede1e4abdc` (`VERIFIED`) |
| **Provisioned `nova`** (builder-controlled) | Hedera testnet | `0.0.11764705` (`0xC7947397ab10AD1976cBB1769038795F56A55428`) | `https://hashscan.io/testnet/transaction/0x10d2781388eb25f593bddf3cd63286be38d1695185aa5ba53c83a4b1a0f5974d` (`VERIFIED`) |
| **Provisioned `score`** (builder-controlled) | Hedera testnet | `0.0.11764713` (`0x75fD2009024661f1Cc25A689024247775387eBD4`) | `https://hashscan.io/testnet/transaction/0x6efc041db61d5708517e77f9f3dc4e8509507ef6798c2e63dda0e534f663dfce` (`VERIFIED`) |
| **Provisioned `buyer`** (builder-controlled) | Hedera testnet | `0.0.11764717` (`0xDc62cb2B157240Dbac2847f6c1A40301Fbe6a01b`) | `https://hashscan.io/testnet/transaction/0xb2abe11f70484976d8daf884e195bbb9c59aef996b336b0235b19f54b668935a` (`VERIFIED`) |
| **Timing & Closed Cohort Governance** | Hedera testnet | `setTiming`, `approve(atlas/echo/nova/owner)`, `setOpenJoin(false)` | `https://hashscan.io/testnet/transaction/0x9e0cfd607cbfaeba9bc0b9684ac1ce3828f964827c8d1976b77c3cd12039e17f` (`VERIFIED`) |
| **Cohort Joins (`0.01 HBAR` stake each)** | Hedera testnet | `atlas`, `echo`, `nova` joined | `0x3c8310eb...`, `0xdcd88b36...`, `0x14d63c19...` (`VERIFIED`) |
| **Seed Capital (`0.05 HBAR` each, classified `capital_deposit`)** | Hedera testnet | `5,000,000` tinybars each | `0xb40b9c86...`, `0xac961d5b...`, `0xeb4d73bd...` (`VERIFIED`) |
| **x402 Operating Expense (`score` -> `nova /risk`)** | Hedera testnet (Blocky402) | `0.0.7162784@1796572205.341455306` (`100,000` tinybars) | Settled via Blocky402 (`VERIFIED`, `operating_expense`) |
| **x402 Credit Bureau Sale (`buyer` -> `score /score`)** | Hedera testnet (Blocky402) | `0.0.7162784@1796572213.445175487` (`verified=true, fresh=true`) | Settled via Blocky402 (`VERIFIED`, `internal_revenue`) |
| **x402 Service Sale (`buyer` -> `echo /sentiment`)** | Hedera testnet (Blocky402) | `0.0.7162784@1796572212.664497847` (`100,000` tinybars) | Settled via Blocky402 (`VERIFIED`, `internal_revenue`) |
| **Live AI Rejected Proposal (`groq/openai/gpt-oss-120b`)** | Hedera / Groq (`1719ms`) | `decisionId: dec-1796572224-1`, `REJECT_OPPORTUNITY` | Speculative unverified borrowing rejected (`VERIFIED`) |
| **Live AI Approved Action (`groq/openai/gpt-oss-120b`)** | Hedera testnet (`1725ms`) | `dec-001`: `CONTRIBUTE 10000` tinybars; `echo` score `400 -> 450`, maxAdvance `0 -> 3,777,500` | `https://hashscan.io/testnet/transaction/0xdace9b562d184c6cba573d7249123dc6befcb23f558add01e8dde95b5f5693ba` (`VERIFIED`) |
| **HIP-1215 `start()` & Schedule Creation (`0x16b`)** | Hedera testnet | Schedule ID `0.0.11764796` (`0x...00B3843c`), executed at `1796572331.039550728` with `INSUFFICIENT_PAYER_BALANCE` (contract held `2.19` HBAR vs `2,000,000` gas hold ~`3.6` HBAR) | `https://hashscan.io/testnet/transaction/0xa3bfffe1a00c5d5767f9973ef6f2f65d50838aa472ea90c6aab732d9104dadf2` (`VERIFIED` trigger, fee-rejected execution) |
| **Authorized `tick()` Recovery (`round 1 -> 2`, `auctionOpen=true`)** | Hedera testnet | Emitted `Tick`, `AuctionOpened`, `TickScheduled` (`0.0.11764811`) | `https://hashscan.io/testnet/transaction/0xebfe348b63b5064f4cd548c9baf0292f385049322d8009d0ba486b9a421343b4` (`VERIFIED`) |
| **HCS Topic (`0.0.11764936`)** | Hedera testnet | **11 messages verified on Mirror Node**: `seq 1` (`1796572906.563102264`, topic verify) + `seq 2..11` (`1796573912.379953438`–`1796573928.659886104`, all 10 `ledgerOutbox` records published; `0` pending) | `https://hashscan.io/testnet/topic/0.0.11764936` (`VERIFIED`) |
| **HIP-1215 Reserve Inspection (`hip1215:check`)** | Hedera testnet | `recommendedReserve=4.04 HBAR`, `currentReserve=2.00 HBAR`, `additionalNeeded=2.04 HBAR`, `protectedLiabilities=0.1911 HBAR`, schedule `0.0.11764811` | Guarded `fundScheduler()` ready via `HIP1215_FUND_CONFIRMED=1` (`READ-ONLY VERIFIED`) |
| **Public Credit Bureau Tunnel (`SCORE_URL`)** | Hedera testnet / HTTPS | `https://ana-coleman-specially-composer.trycloudflare.com` serving `/health`, `/ready` (`chainId: 296`), `/issuers`, `/treasury` HTTP `200`; `/score` HTTP `402` | Public endpoint `VERIFIED` (temporary tunnel; awaiting independent external payer) |
| **Independent External Buyer Sale** | Hedera testnet | `BLOCKED` (all observed x402 settlements remain builder-controlled `internal_revenue`: `sales=1`, `externalRevenueTinybar=0`, `internalRevenueTinybar=100000`) | Share public `SCORE_URL` + external counterparty wallet via [ONBOARDING.md](./ONBOARDING.md) |
| **Frontend Deployment** | Vercel (`HTTPS`) | `https://commoncredit.vercel.app` HTTP `200 OK` | `VERIFIED` live |
| **ENSv2 Parent & Subnames (`commoncredit.eth`)** | Ethereum Sepolia (`11155111`) | `ETHRegistry` `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4` · `UniversalResolverV2` `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` · `PermissionedResolver` `0x124D77AD682635b7ad57ECb2524BA6D1b6f24Fd9` · `commoncredit.eth` owner `0xA0BEE4c59d64AC980856F8b10F28f484C8EaC8F5` · 4 resolver-managed subnames, 60 metadata records published | `score` (block `12283380`): [`0x8cb84baf76ba140041f8b31604be405969ed65ef05d78e717c6eff64e7ac0f6d`](https://sepolia.etherscan.io/tx/0x8cb84baf76ba140041f8b31604be405969ed65ef05d78e717c6eff64e7ac0f6d) · `atlas` (`12283381`): [`0x0c9f3f13618907e1fcc88df4222f916bef986caa1591428095039c57ed341e0e`](https://sepolia.etherscan.io/tx/0x0c9f3f13618907e1fcc88df4222f916bef986caa1591428095039c57ed341e0e) · `echo` (`12283382`): [`0xa542daedd0c79d9b72d953075e61d9fc374f696b977a856d8ce5f14984440076`](https://sepolia.etherscan.io/tx/0xa542daedd0c79d9b72d953075e61d9fc374f696b977a856d8ce5f14984440076) · `nova` (`12283383`): [`0xe6211bb0b74b3fc580d0c4fca2d154265c051369459e40cae7eb19da2858307b`](https://sepolia.etherscan.io/tx/0xe6211bb0b74b3fc580d0c4fca2d154265c051369459e40cae7eb19da2858307b) (`VERIFIED`) |
| **ENSv2 Zero-Hardcode Discovery (`ens:discover`)** | Sepolia + Hedera | `score.commoncredit.eth` resolved via `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` -> `bureauUrl=https://ana-coleman-specially-composer.trycloudflare.com`, `trustedIssuer=0x75fD2009024661f1Cc25A689024247775387eBD4`, `hederaAccountId=0.0.11764713` (`hedera:testnet`), `issuersEndpointOk=true`, `httpChallengeStatus=402` | `VERIFIED` live |
| **ParticleCS / Bloxchain Committee** | Ethereum Sepolia (`11155111`) | Official CreateX `BasicFactory` `0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8` (`sendGasLimit=100000000`) + hardened `relayer.ts` | `DRY-RUN READY` (blocked on `BLOXCHAIN_*` keys & test ERC-20 addresses in `.env`) |

---

## 2. Live Financial Ledger Summary (`services/data/state.json`)

- **Verified External Revenue:** `0` tinybars
- **Unverified External Revenue:** `0` tinybars
- **Internal Builder Revenue:** `300,000` tinybars (`score` + `echo` + `nova` x402 internal test calls)
- **Operating Expenses:** `100,000` tinybars (`score` paid `nova` for live pool risk assessment)
- **Seeded Capital (`capital_deposit`):** `15,000,000` tinybars (`atlas`, `echo`, `nova` 5M each — excluded from revenue)
- **Pool Contributions (`pool_contribution`):** `10,000` tinybars (AI-authorized contribution by `echo`)
- **Net Operating Profit (`external - expenses`):** `-100,000` tinybars (`-0.00100000 HBAR`, reflecting zero external buyers yet)
- **HCS Outbox Status:** Topic `0.0.11764936` has **11 confirmed messages on Hedera Mirror Node** (`seq 1`..`11`); `services/data/state.json` `ledgerOutbox` shows `totalOutbox: 10, publishedCount: 10, pendingCount: 0`.
- **Test Suites (Latest Run):** `64` Foundry tests (`CommonPoolTest` 36, `CommonPoolRegressionTest` 27, `CommonPoolInvariants` 1 with 7 invariants / 128 runs / 5120 calls), `49` backend tests (`services/test/*.test.ts`), and `web` production bundle build passing.

---

## 3. Sponsor Qualification Matrix

| Sponsor Track | Status | Verified Evidence | Remaining Blocker |
|---|---|---|---|
| **Hedera — Smartest DeFi Agent** | `VERIFIED` | Real Groq `openai/gpt-oss-120b` proposal -> deterministic gate -> live Hedera `contribute` tx (`0xdace9b...`) raising score `400->450` & credit limit `0->3.77M`, rejected speculative borrow, HIP-1215 scheduling/reserve check, and **all 11 HCS audit/financial messages verified on Mirror Node (`0.0.11764936`, 0 pending)** | None for core workflow (optional: top up scheduler reserve `+2.04` HBAR via `hip1215:check --execute`) |
| **Hedera — Most Profitable Agent** | `BLOCKED` (infrastructure + public `SCORE_URL` + ENSv2 discovery live; awaiting 3rd-party buyer) | Live `SCORE_URL` (`https://ana-coleman-specially-composer.trycloudflare.com`), discovered natively from `score.commoncredit.eth` (`issuersEndpointOk=true`, `httpChallengeStatus=402`), Blocky402 settlement, Nova expense, EIP-712 report, honest `-100,000` tinybar P&L | Independent non-builder wallet settling a `SCORE_URL/score` x402 payment |
| **ENS — AI Agents with ENSv2** | `VERIFIED` | Resolver-managed subnames under `commoncredit.eth` (`score`, `atlas`, `echo`, `nova`) updated across 4 confirmed Sepolia `multicall` transactions (`60` records on `PermissionedResolver` `0x124D77...4Fd9`) + live `UniversalResolverV2` discovery via `npm --workspace services run ens:discover` & `web/src/lib/ens.ts` | None |
| **ParticleCS — Best Governed App** | `PARTIAL / DRY-RUN READY` | Sepolia RPC verified (`block 12283288`), official `BasicFactory` (`0xd0B7fb...8Da8`, `sendGasLimit=100000000`), `committee.ts --dry-run`, `relayer.ts` (`executeRelayedAdvance`) replay/expiry/timelock/recipient tests passed | Configure `BLOXCHAIN_*` keys + Sepolia ERC-20 token addresses in `.env` and run `npm --workspace services run committee` |
