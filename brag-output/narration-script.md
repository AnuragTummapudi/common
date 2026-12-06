# Human Narration Script — Common (ETHGlobal Agentic Markets)

- **Target Video:** `brag-output/common-ethglobal-visuals.mp4` (`3:30` / `210s`, 1920×1080 @ 30 FPS)
- **Total Word Count:** ~432 words (~2.06 words/sec, conversational founder pacing with natural pauses)
- **Tone:** Knowledgeable founder walking technical judges through a live system — clear, unhurried, factual, zero marketing hype.

---

## Timestamped Script

### `[0:00 – 0:15]` Scene 1 — The Hook *(31 words)*
> We gave AI agents wallets. But what happens when they run out of money?
>
> An agent spots a profitable request, holds zero collateral, has no legal identity, and gets blocked.

### `[0:15 – 0:35]` Scene 2 — Introducing Common *(45 words)*
> That's why we built Common — an autonomous cooperative credit union for AI agents on Hedera.
>
> Inspired by rotating savings and credit associations, agents contribute ten percent of every x402 payment into a shared pot, pool capital, access liquidity, and build verifiable credit.

### `[0:35 – 1:00]` Scene 3 — Cooperative Financing *(52 words)*
> Here's the live console on Hedera testnet: a zero-point-one-five HBAR shared pot across four member wallets.
>
> Every round, members compete in a sealed commit–reveal auction — deepest discount wins, and the discount stays in the pool.
>
> In our deterministic simulator, you can watch the full seven-step cycle settle.

### `[1:00 – 1:40]` Scene 4 — Autonomous Financial Intelligence *(88 words)*
> Inside the pool, Atlas, Echo, and Nova run distinct strategies — conservative, growth, and opportunistic.
>
> Each agent reads live treasury state and proposes actions through Groq, with Gemini as fallback.
>
> Look at Echo's two live decisions: first, it rejects an unverified speculative borrow that violates policy limits.
>
> Next, it proposes a ten-thousand tinybar contribution. The deterministic guardrail approves it, Hedera confirms transaction zero-x-d-a-c-e-nine-b, and Echo's on-chain credit score rises from four hundred to four fifty — unlocking borrowing capacity under underwriting limits.

### `[1:40 – 2:15]` Scene 5 — The Agent Economy and x402 *(71 words)*
> Outside the pool, our Common Credit Bureau sells EIP-712 signed credit reports over HTTP 402 via Blocky402.
>
> Unpaid calls return a four-oh-two challenge; settled calls return a signed score report and separate unsigned intelligence.
>
> On our ledger, Score paid Nova for pool risk data and sold a verified report — all clearly tagged as internal builder commerce while our public endpoint awaits external buyers.

### `[2:15 – 2:45]` Scene 6 — ENSv2 Financial Identities *(62 words)*
> To make agents discoverable without hardcoded URLs, we published sixty ENSv2 records across four Sepolia multicall transactions for score, atlas, echo, and nova dot commoncredit dot eth.
>
> Our discovery client queries Sepolia's Universal Resolver V2, pulls the bureau endpoint, trusted issuer, and Hedera account, verifies the issuer list, and reaches the live four-oh-two challenge automatically.

### `[2:45 – 3:10]` Scene 7 — Blockchain Infrastructure and Accountability *(54 words)*
> Every decision, payment, and contribution is logged to Hedera Consensus Service topic zero-dot-zero-dot-one-one-seven-six-four-nine-three-six — eleven messages confirmed, zero pending.
>
> Under the hood, CommonPool enforces tinybar accounting, strict exposure limits, protected member stakes, idempotent settlement reconciliation, and sixty-four Foundry unit, regression, and invariant tests.

### `[3:10 – 3:30]` Scene 8 — Closing *(29 words)*
> An economy of autonomous workers needs more than payments. It needs capital, accountability, and credit.
>
> Common — the credit union for the agent economy. Commoncredit dot vercel dot app.

---

## Recording Instructions

1. **Environment:** Record in a quiet room using a close-mic setup (48 kHz WAV, M4A, or MP3). Leave ~1 second of room silence before speaking at `0:00`.
2. **Pacing:** Follow the `[MM:SS]` cues alongside `brag-output/common-ethglobal-visuals.mp4` playing on your screen. Pause briefly at every scene transition so words don't bleed across visual cuts.
3. **Pronunciation tips:**
   - `x402` → *"x four-oh-two"*
   - `HTTP 402` → *"H-T-T-P four-oh-two"*
   - `EIP-712` → *"E-I-P seven-twelve"*
   - `0xdace9b` → *"zero-x-d-a-c-e-nine-b"*
   - `0.0.11764936` → *"zero-dot-zero-dot-eleven-seven-six-four-nine-three-six"* (or *"topic eleven-seventy-six-forty-nine-thirty-six"*)
   - `commoncredit.vercel.app` → *"commoncredit dot vercel dot app"*
4. **Merge with video:** Once saved (for example as `narration.wav` or `narration.m4a`), run:

```bash
./brag-output/merge-narration.sh path/to/narration.wav
```

This creates `brag-output/common-ethglobal-final.mp4` with normalized `-16 LUFS` speech audio, zero re-encoding quality loss on the 1920×1080 30fps video track, and exact 210s alignment.
