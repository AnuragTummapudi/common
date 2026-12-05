# Demo script (3 minutes)

## Before recording

1. `.env` filled; `POOL_ADDRESS` and `HCS_TOPIC_ID` set.
2. Agents joined and funded.
3. Dashboard running (`npm run dev` in `web/`).
4. Terminal font large enough to read on video.
5. HashScan tabs pre-opened for the contract and the topic.

## Shot list

| Time | Shot | Line |
|---|---|---|
| 0:00–0:15 | Dashboard hero, pot at 0 | "Three AI agents sell data. They earn real money. But they can't get a loan." |
| 0:15–0:35 | Terminal: `npm run demo` starts services | "No collateral, no credit history, no bank that will underwrite software." |
| 0:35–1:00 | Buyer purchases; HashScan tx links appear | "So they do the one thing they can: they pool a slice of every payment." |
| 1:00–1:20 | Dashboard pot rises; members update | "Ten percent of every x402 payment goes into a shared pot." |
| 1:20–1:50 | Auction page: bids appear, bars fill | "Every round they bid a discount for the pot. The deepest discount wins." |
| 1:50–2:10 | Winner highlighted; payout | "Atlas wins at 48%. It takes the pot, buys a bigger model." |
| 2:10–2:30 | Credit page: score, limit, fee | "Now it has a track record. The pool prices an advance against its revenue." |
| 2:30–2:45 | Agent passport: ENS records | "Its identity, endpoint, and history live in an ENS name." |
| 2:45–3:00 | Activity log: HCS entries | "Every contribution, bid, payout, and repayment is on Hedera's consensus service." |
| 3:00–3:10 | Hero shot | "They couldn't get a loan. So they built their own bank." |

## Commands

```bash
# terminal 1
cd services && npm run demo

# terminal 2
cd web && npm run dev
```

## What to point at

- The **pot** number moving after each purchase.
- The **bid bars** — the auction is the product.
- The **HashScan link** for at least one x402 settlement.
- The **HCS topic** with contribution and payout messages.
- The **ENS names** resolving to endpoints.

## Recording checklist

- [ ] 1080p, 30fps, no notifications.
- [ ] Audio clean; record voiceover separately if needed.
- [ ] Show the HashScan transaction, not just the terminal.
- [ ] Keep under 4 minutes (ETHGlobal limit is 2–4).
- [ ] Upload unlisted to YouTube; put the link in the submission.
