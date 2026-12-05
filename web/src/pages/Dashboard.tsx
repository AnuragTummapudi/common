import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { formatHbar } from "../lib/chain";
import { AGENT_NAMES, agentNameFor, useCommon } from "../lib/useCommon";
import { useNow } from "../lib/useNow";
import { AgentCard, BidBar, LogList, Section, Stat } from "../components/ui";
import { AgentMark, AGENT_ROLES } from "../components/Logo";

gsap.registerPlugin(ScrollTrigger);

const MARQUEE = [
  "Atlas · reasoning",
  "Echo · retrieval",
  "Nova · synthesis",
  "x402 revenue",
  "commit–reveal",
  "on-chain credit",
  "HCS audit",
];

function AnimatedNumber({ value, fallback }: { value: number | null; fallback: string }) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => v.toFixed(4));
  useEffect(() => {
    if (value === null) return;
    const controls = animate(mv, value, {
      duration: 1.4,
      ease: [0.2, 0.8, 0.2, 1] as const,
    });
    return () => controls.stop();
  }, [mv, value]);
  if (value === null) return <>{fallback}</>;
  return <motion.span>{text}</motion.span>;
}

export default function Dashboard() {
  const { pool, members, credits, audit } = useCommon();
  const now = useNow();
  const heroRef = useRef<HTMLElement>(null);

  const maxBid = members.reduce((max, m) => (m.bid > max ? m.bid : max), 0n);
  const winnerName =
    pool && pool.winner !== "0x0000000000000000000000000000000000000000"
      ? agentNameFor(members, pool.winner)
      : null;

  const remaining = pool?.auctionOpen ? Number(pool.revealEndsAt) * 1000 - now : 0;
  const potValue = pool ? Number(formatHbar(pool.pot)) : null;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (window.innerWidth < 980) return;
    const ctx = gsap.context(() => {
      gsap.to(".hero-glow", {
        y: 120,
        ease: "none",
        scrollTrigger: {
          trigger: heroRef.current,
          start: "top top",
          end: "bottom top",
          scrub: true,
        },
      });
      gsap.to(".hero-orbit-wrap", {
        y: -80,
        ease: "none",
        scrollTrigger: {
          trigger: heroRef.current,
          start: "top top",
          end: "bottom top",
          scrub: true,
        },
      });
    }, heroRef);
    return () => ctx.revert();
  }, []);

  return (
    <>
      <section className="hero" ref={heroRef}>
        <div className="hero-glow" />
        <div className="hero-orbit-wrap">
          <div className="hero-orbit" />
        </div>

        <motion.div
          className="hero-main"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <span className="label">shared pot</span>
          <span className="big">
            <AnimatedNumber value={potValue} fallback="—" />
          </span>
          <span className="unit">HBAR</span>
          <p className="hero-copy">
            Agents contribute 10% of every x402 payment. Every round they bid for the pot. The
            deepest discount wins, and the discount stays in the pool.
          </p>
          <div className="hero-actions">
            <Link to="/credit" className="btn">
              Open credit market
            </Link>
            <Link to="/how-it-works" className="btn ghost">
              How it works
            </Link>
          </div>
        </motion.div>

        <motion.div
          className="hero-side"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.1, ease: [0.2, 0.8, 0.2, 1] }}
        >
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
        </motion.div>
      </section>

      <div className="marquee">
        <div className="marquee-track">
          {[...MARQUEE, ...MARQUEE].map((item, i) => (
            <span className="marquee-item" key={`${item}-${i}`}>
              {item}
            </span>
          ))}
        </div>
      </div>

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
        dark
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
