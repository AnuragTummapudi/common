import { displayAgent, formatHbar, isConfigured } from "../lib/chain";
import { AGENT_NAMES, agentNameFor, useCommon } from "../lib/useCommon";
import { useNow } from "../lib/useNow";
import { BidBar, Section, Stat } from "../components/ui";

export default function Auction() {
  const { pool, members } = useCommon();
  const now = useNow();

  const nowSec = Math.floor(now / 1000);
  const phase = !pool?.auctionOpen
    ? "closed"
    : nowSec < Number(pool.commitEndsAt)
      ? "commit"
      : nowSec < Number(pool.revealEndsAt)
        ? "reveal"
        : "settling";

  const phaseEnd = phase === "commit" ? pool?.commitEndsAt : pool?.revealEndsAt;
  const remaining = phaseEnd ? Math.max(0, Number(phaseEnd) * 1000 - now) : 0;

  const winnerName =
    pool && pool.winner !== "0x0000000000000000000000000000000000000000"
      ? displayAgent(agentNameFor(members, pool.winner))
      : null;

  return (
    <>
      <section className="auction-hero">
        <div>
          <span className="label">
            {isConfigured ? `round ${pool?.round.toString() ?? "—"} auction` : `simulated round ${pool?.round.toString() ?? "—"}`}
          </span>
          <h1 className="auction-title">
            {phase === "closed" ? (winnerName ? "settled" : "closed") : `${Math.floor(remaining / 1000)}s`}
          </h1>
          <p className="muted">
            {phase === "commit"
              ? "Commit phase. Bids are sealed: members submit a hash, not a price."
              : phase === "reveal"
                ? "Reveal phase. Members publish their discount and salt; only revealed bids can win."
                : phase === "settling"
                  ? "Reveal closed. The deepest revealed discount wins."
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

      <Section title="Phases" note="commit → reveal → settle">
        <div className="phases">
          <div className={`phase ${phase === "commit" ? "active" : ""}`}>
            <span className="phase-num">01</span>
            <h3>Commit</h3>
            <p>Members submit keccak256(discount, salt, member, round). The price stays hidden.</p>
          </div>
          <div className={`phase ${phase === "reveal" ? "active" : ""}`}>
            <span className="phase-num">02</span>
            <h3>Reveal</h3>
            <p>Members publish the discount and salt. A wrong salt is rejected.</p>
          </div>
          <div className={`phase ${phase === "settling" || phase === "closed" ? "active" : ""}`}>
            <span className="phase-num">03</span>
            <h3>Settle</h3>
            <p>The deepest revealed discount wins; ties go to the earliest reveal.</p>
          </div>
        </div>
      </Section>

      <Section
        title="Bids"
        note={phase === "commit" ? "sealed until reveal" : "revealed discounts"}
      >
        <div className="bids large">
          {members.map((m, i) => (
            <BidBar key={m.wallet} name={AGENT_NAMES[i] ?? m.wallet} bid={m.bid} />
          ))}
          <div className="bid-scale" aria-hidden="true">
            <span>0%</span>
            <span>25%</span>
            <span>50%</span>
            <span>75%</span>
            <span>100%</span>
          </div>
        </div>
      </Section>

      <Section title="Rules">
        <ol className="rules">
          <li>Each member contributes 10% of every x402 payment to the pot.</li>
          <li>During commit, members submit a hash of their discount and a secret salt.</li>
          <li>During reveal, members publish the discount and salt; the contract verifies the hash.</li>
          <li>The deepest revealed discount wins; ties go to the earliest reveal.</li>
          <li>The winner receives <span className="mono">pot × (1 − discount)</span>.</li>
          <li>The discount stays in the pot for the next round.</li>
          <li>A member can win once; after that they keep contributing but cannot bid.</li>
        </ol>
      </Section>
    </>
  );
}
