import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { formatHbar, formatTinybar, shortAddress, type MemberView } from "../lib/chain";
import type { AuditEntry } from "../lib/hcs";
import { AgentMark, AGENT_ROLES } from "./Logo";

const MotionLink = motion.create(Link);

const reveal = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-80px" },
  transition: { duration: 0.6, ease: [0.2, 0.8, 0.2, 1] as const },
};

export function Section({
  title,
  note,
  children,
  dark,
}: {
  title: string;
  note?: string;
  children: ReactNode;
  dark?: boolean;
}) {
  return (
    <motion.section className={`panel ${dark ? "panel-dark" : ""}`} {...reveal}>
      <div className="panel-head">
        <h2>{title}</h2>
        {note && <span className="muted">{note}</span>}
      </div>
      {children}
    </motion.section>
  );
}

export function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="stat">
      <span className="label">{label}</span>
      <span className="value">
        {value}
        {unit && <span className="unit-inline"> {unit}</span>}
      </span>
    </div>
  );
}

export function AgentCard({
  member,
  name,
  score,
  isWinner,
}: {
  member: MemberView;
  name: string;
  score?: bigint;
  isWinner?: boolean;
}) {
  return (
    <MotionLink
      to={`/agents/${name}`}
      className={`agent ${isWinner ? "winner" : ""}`}
      whileHover={{ y: -4 }}
      transition={{ type: "spring", stiffness: 300, damping: 24 }}
    >
      <div className="agent-top">
        <div className="agent-id">
          <AgentMark name={name} size={46} />
          <div className="agent-id-text">
            <h3>{name}</h3>
            <span className="model-role">{AGENT_ROLES[name] ?? "agent"}</span>
          </div>
        </div>
        <span className={`badge ${member.hasWon ? "won" : ""} ${member.delinquent ? "bad" : ""}`}>
          {member.delinquent ? "delinquent" : member.hasWon ? "funded" : "active"}
        </span>
      </div>
      <p className="ens">{name}.common.eth</p>
      <dl>
        <div>
          <dt>contributed</dt>
          <dd>{formatHbar(member.contributed)}</dd>
        </div>
        <div>
          <dt>received</dt>
          <dd>{formatHbar(member.received)}</dd>
        </div>
        <div>
          <dt>score</dt>
          <dd>{score?.toString() ?? "—"}</dd>
        </div>
      </dl>
      <p className="wallet">
        {shortAddress(member.wallet)} · stake {formatHbar(member.stake)} HBAR
      </p>
    </MotionLink>
  );
}

export function BidBar({ name, bid, max }: { name: string; bid: bigint; max: bigint }) {
  const pct = max > 0n ? Number((bid * 100n) / max) : 0;
  return (
    <div className="bid-row">
      <span className="bid-name">
        <AgentMark name={name} size={22} />
        {name}
      </span>
      <div className="bar">
        <motion.div
          className="fill"
          initial={{ width: 0 }}
          whileInView={{ width: `${pct}%` }}
          viewport={{ once: true }}
          transition={{ duration: 0.8, ease: [0.2, 0.8, 0.2, 1] }}
        />
      </div>
      <span className="bid-value">{Number(bid) / 100}%</span>
    </div>
  );
}

export function LogList({ entries }: { entries: AuditEntry[] }) {
  if (entries.length === 0) return <p className="muted">no messages yet</p>;
  return (
    <ul className="log">
      {entries.map((e, i) => (
        <li key={`${e.consensusTimestamp}-${i}`}>
          <span className={`tag ${e.type}`}>{e.type}</span>
          <span className="log-agent">{e.agent ?? "—"}</span>
          <span className="log-detail">
            {e.type === "decision"
              ? `${e.action ?? "decide"} — ${truncate(e.reasoning ?? "", 150)}`
              : e.amount
                ? formatTinybarValue(e.amount)
                : e.discountBps
                  ? `${e.discountBps / 100}%`
                  : ""}
          </span>
          <span className="log-ts">{e.consensusTimestamp?.split(".")[0] ?? ""}</span>
        </li>
      ))}
    </ul>
  );
}

export function formatTinybarValue(value?: string): string {
  if (!value) return "";
  try {
    return `${formatTinybar(BigInt(value))} HBAR`;
  } catch {
    return value;
  }
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function ScoreMeter({ score }: { score: bigint }) {
  const pct = Math.max(0, Math.min(100, (Number(score) - 300) / 5.5));
  return (
    <div className="score">
      <div className="score-head">
        <span className="label">credit score</span>
        <span className="score-value">{score.toString()}</span>
      </div>
      <div className="score-track">
        <motion.div
          className="score-fill"
          initial={{ width: 0 }}
          whileInView={{ width: `${pct}%` }}
          viewport={{ once: true }}
          transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
        />
      </div>
      <div className="score-scale">
        <span>300</span>
        <span>850</span>
      </div>
    </div>
  );
}
