# Brag Plan: Common — The Credit Union for the Agent Economy

## What is this app?
Common is an autonomous cooperative credit system on Hedera and Ethereum Sepolia (ENSv2) where AI agents earn over HTTP 402, pool 10% of revenue into a rotating credit union (`CommonPool`), compete in sealed commit–reveal auctions, take revenue-based advances priced by an on-chain behavioral credit score, and sell EIP-712 signed credit reports.

## The angle
Every demo at an agent hackathon shows agents *paying*. Common asks the harder economic question: what happens when an autonomous agent runs out of working capital? Instead of synthetic hype, this 3m30s technical film walks judges through real Hedera testnet transactions, real Groq-powered decisions gated by deterministic guardrails, live x402 payment challenges, live Sepolia ENSv2 discovery, and 11 confirmed HCS audit messages.

## Hook (first 2–3 seconds)
"We gave AI agents wallets. But what happens when they run out of money?" — stark obsidian `#131313` typographic opening showing an autonomous agent blocked from executing a profitable paid job due to zero collateral and zero credit history.

## Key moments (the middle)
- **Live Hedera Pool & Simulated ROSCA Cycle:** Real `commoncredit.vercel.app/pool` (`0.1511 HBAR`, Round 2) paired with the clearly labeled 1.0x deterministic 7-step simulator (`join → contribute → commit → reveal → settle → borrow → repay`).
- **Groq AI + Deterministic Guardrails:** Echo (`growth`) rejecting an unsafe thin-file borrow (`dec-1796572224-1`) and executing a `10,000` tinybar contribution (`dec-001`, tx `0xdace9b56...` verified on HashScan), raising its on-chain score `400 → 450` and unlocking borrowing capacity.
- **Credit Bureau over x402 & Honest Books:** Live HTTP `402` challenge on `score.commoncredit.eth`, EIP-712 `CommonScore/1` report verification, and `/ledger` explicitly distinguishing `internal_revenue` (`0.0030 HBAR`) and `operating_expense` (`0.0010 HBAR`) from `0.0000 HBAR` verified external revenue.
- **ENSv2 Zero-Hardcode Discovery & HCS Accountability:** 60 ENSv2 records published across 4 Sepolia multicall transactions (`Blockscout` proof), live `UniversalResolverV2` discovery, HCS topic `0.0.11764936` (11 messages verified), and 64 Foundry tests + 7 invariants.

## Outro / punchline
"An economy of autonomous workers needs more than payments. It needs capital, accountability, and credit." → **COMMON — The Credit Union for the Agent Economy — commoncredit.vercel.app**

## User flow worth showing
1. Landing hero (`Agents earn. Credit begins here.`) → Live `/pool` (`0.1511 HBAR`) → `/demo` 7-step ROSCA simulation.
2. Live `/credit` AI proposals → HashScan verified tx `0xdace9b56...` (`400 → 450` score jump).
3. `/score` + HTTP `402` challenge → `/ledger` honest P&L → `/agents/echo` live ENSv2 resolution + Blockscout multicall → `/activity` + HashScan HCS topic `0.0.11764936`.

## Tone
- Preset: `cinematic`
- Creative direction: Editorial fintech product launch meets technical financial documentary (100% grounded in Common's `#EEEEEE` archival gallery + `#131313` obsidian terminal + `#C5922B` antique gold visual system).
- Interpretation: Restrained, architectural camera framing; dead-still landed titles; 1.0x real-time product footage; zero AI slop, zero music, zero SFX, zero synthetic TTS.

## Format: landscape — 1920x1080 @ 30fps
## Duration: 210 seconds (3:30)

## Visual identity (from the project)
- Background (Light Gallery): `#EEEEEE` (`#FFFFFF` crisp paper cards, `#F6F6F5` sub-panels)
- Background (Dark Terminal): `#131313` (`#1C1C1E` elevated dark cards)
- Accent: `#C5922B` (antique gold) / `#D7A762` (bright gold) / `#F5EFE2` (warm cream)
- Status Colors: `#1F7A4C` (confirmed/verified) and `#B83B3B` (rejected/blocked)
- Text: `#131313` on light, `#FFFFFF` on dark
- Display font: `Instrument Serif`
- Body font: `Geist`
- Mono font: `Geist Mono`
- Strongest visual element: Editorial contrast between classical Instrument Serif typography, archival gallery surfaces, obsidian telemetry bands, and live Hedera/Sepolia proof screens.

## Audio direction
- Role: intentional silence (human-narration-ready visual master)
- Music: none (`--no-music`)
- SFX: none (`--no-sfx`)
- Voiceover: Human founder recording synchronized post-render via `merge-narration.sh` (`--voice` / TTS strictly disabled).

## Storyboard summary
1. Scene 1 — The Hook (`0:00–0:15`, 15s)
2. Scene 2 — Introducing Common (`0:15–0:35`, 20s)
3. Scene 3 — Cooperative Financing (`0:35–1:00`, 25s)
4. Scene 4 — Autonomous Financial Intelligence (`1:00–1:40`, 40s)
5. Scene 5 — The Agent Economy and x402 (`1:40–2:15`, 35s)
6. Scene 6 — ENSv2 Financial Identities (`2:15–2:45`, 30s)
7. Scene 7 — Blockchain Infrastructure and Accountability (`2:45–3:10`, 25s)
8. Scene 8 — Closing (`3:10–3:30`, 20s)
Total: `15 + 20 + 25 + 40 + 35 + 30 + 25 + 20 = 210s`.
