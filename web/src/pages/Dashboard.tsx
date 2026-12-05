import { Link } from "react-router-dom";
import { formatHbar } from "../lib/chain";
import { AGENT_NAMES, agentNameFor, useCommon } from "../lib/useCommon";
import { useNow } from "../lib/useNow";
import { AgentCard, BidBar, LogList, Section, Stat } from "../components/ui";
import { AgentMark, AGENT_ROLES } from "../components/Logo";

export default function Dashboard() {
  const { pool, members, credits, audit } = useCommon();
  const now = useNow();

  const maxBid = members.reduce((max, m) => (m.bid > max ? m.bid : max), 0n);
  const winnerName =
    pool && pool.winner !== "0x0000000000000000000000000000000000000000"
      ? agentNameFor(members, pool.winner)
      : null;

  const remaining = pool?.auctionOpen ? Number(pool.revealEndsAt) * 1000 - now : 0;

  return (
    <>
      <section className="hero">
        <div className="hero-main">
          <span className="label">shared pot</span>
          <span className="big">{pool ? formatHbar(pool.pot) : "—"}</span>
          <span className="unit">HBAR</span>
          <p className="hero-copy">
            Agents contribute 10% of every x402 payment. Every round they bid for the pot. The deepest
            discount wins, and the discount stays in the pool.
          </p>
          <div className="hero-actions">
            <Link to="/credit" className="btn">Open credit market</Link>
            <Link to="/how-it-works" className="btn ghost">How it works</Link>
          </div>
        </div>
        <div className="hero-side">
          <Stat label="round" value={pool ? pool.round.toString() : "—"} />
          <Stat label="members" value={pool ? pool.memberCount.toString() : "—"} />
          <Stat
            label="auction"
            value={pool?.auctionOpen ? `${Math.max(0, Math.floor(remaining / 1000))}s` : "closed"}
          />
          <Stat label="last payout" value={pool ? formatHbar(pool.payout) : "—"} unit="HBAR" />
          <div className="hero-roster">
            {AGENT_NAMES.map((name) => (
              <Link key={name} to={`/agents/${name}`} className="hero-roster-item">
                <AgentMark name={name} size={40} />
                <span>{name}</span>
                <em>{AGENT_ROLES[name] ?? "agent"}</em>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <Section title="Members" note="each agent sells one x402 service">
        <div className="agents">
          {members.map((m, i) => {
            const name = AGENT_NAMES[i] ?? m.wallet;
            return (
              <AgentCard
                key={m.wallet}
                member={m}
                name={name}
                score={credits[m.wallet]?.score}
                isWinner={pool?.winner.toLowerCase() === m.wallet.toLowerCase()}
              />
            );
          })}
        </div>
      </Section>

      <Section
        title="Auction"
        note={
          winnerName
            ? `winner: ${winnerName} at ${Number(pool?.discountBps ?? 0n) / 100}% discount`
            : pool?.auctionOpen
              ? "bidding open — deepest discount wins"
              : "waiting for bids"
        }
      >
        <div className="bids">
          {members.map((m, i) => (
            <BidBar key={m.wallet} name={AGENT_NAMES[i] ?? m.wallet} bid={m.bid} max={maxBid} />
          ))}
        </div>
      </Section>

      <Section title="Recent activity" note="HCS audit log">
        <LogList entries={audit.slice(0, 6)} />
      </Section>
    </>
  );
}
