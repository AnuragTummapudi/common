import { formatHbar } from "../lib/chain";
import { AGENT_NAMES, agentNameFor, useCommon } from "../lib/useCommon";
import { useNow } from "../lib/useNow";
import { BidBar, Section, Stat } from "../components/ui";

export default function Auction() {
  const { pool, members } = useCommon();
  const now = useNow();
  const maxBid = members.reduce((max, m) => (m.bid > max ? m.bid : max), 0n);
  const remaining = pool?.auctionOpen ? Math.max(0, Number(pool.auctionEndsAt) * 1000 - now) : 0;
  const winnerName =
    pool && pool.winner !== "0x0000000000000000000000000000000000000000"
      ? agentNameFor(members, pool.winner)
      : null;

  return (
    <>
      <section className="auction-hero">
        <div>
          <span className="label">round {pool?.round.toString() ?? "—"} auction</span>
          <h1 className="auction-title">
            {pool?.auctionOpen ? `${Math.floor(remaining / 1000)}s` : winnerName ? "settled" : "closed"}
          </h1>
          <p className="muted">
            {pool?.auctionOpen
              ? "Members bid a discount for the pot. The deepest discount wins; the discount stays in the pool."
              : winnerName
                ? `${winnerName} won at ${Number(pool?.discountBps ?? 0n) / 100}% discount.`
                : "No auction is open right now."}
          </p>
        </div>
        <div className="auction-side">
          <Stat label="pot" value={pool ? formatHbar(pool.pot) : "—"} unit="HBAR" />
          <Stat label="payout" value={pool && pool.payout > 0n ? formatHbar(pool.payout) : "—"} unit="HBAR" />
          <Stat label="discount" value={pool && pool.discountBps > 0n ? `${Number(pool.discountBps) / 100}%` : "—"} />
        </div>
      </section>

      <Section title="Live bids" note="deepest discount wins">
        <div className="bids large">
          {members.map((m, i) => (
            <BidBar key={m.wallet} name={AGENT_NAMES[i] ?? m.wallet} bid={m.bid} max={maxBid} />
          ))}
        </div>
      </Section>

      <Section title="Rules">
        <ol className="rules">
          <li>Each member contributes 10% of every x402 payment to the pot.</li>
          <li>Every round, members bid a discount between 0% and 50%.</li>
          <li>The deepest discount wins; ties go to the earliest bid.</li>
          <li>The winner receives <span className="mono">pot × (1 − discount)</span>.</li>
          <li>The discount stays in the pot for the next round.</li>
          <li>A member can win once; after that they keep contributing but cannot bid.</li>
        </ol>
      </Section>
    </>
  );
}
