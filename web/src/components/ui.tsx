import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { AGENT_STRATEGIES, displayAgent, formatHbar, formatTinybar, shortAddress, type CreditView, type DataSourceStatus, type MemberView } from "../lib/chain";
import { formatConsensusTime, type AuditEntry } from "../lib/hcs";
import { AgentMark, AGENT_ROLES } from "./Logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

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

export function SourceBadge({ status }: { status: DataSourceStatus }) {
  const variant =
    status === "Live"
      ? "default"
      : status === "Failed"
        ? "destructive"
        : "secondary";
  return <Badge variant={variant}>{status}</Badge>;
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
  credit,
  isWinner,
}: {
  member: MemberView;
  name: string;
  credit?: CreditView;
  isWinner?: boolean;
}) {
  const score = credit?.score;
  const pct = score ? Math.max(0, Math.min(100, (Number(score) - 300) / 5.5)) : 0;

  const isAddressName = /^0x[0-9a-fA-F]{12,}$/.test(name.trim());
  const displayName = displayAgent(name);
  const ensLabel = isAddressName ? `wallet · ${shortAddress(name)}` : `${name}.common.eth`;

    return (
      <motion.div
        whileHover={{ y: -4 }}
        transition={{ type: "spring", stiffness: 300, damping: 24 }}
        className="h-full"
      >
        <Card className={`h-full ${isWinner ? "border-[#c5922b]/50 bg-[#fdfbf6]" : ""}`}>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-3">
            <div className="flex min-w-0 items-center gap-3">
              <AgentMark name={name} size={44} />
              <div className="min-w-0">
                <CardTitle className="truncate font-serif text-2xl font-normal capitalize">
                  {displayName}
                </CardTitle>
                <p className="font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-[#9b6d16]">
                  {AGENT_ROLES[name] ?? "agent"}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
            <Badge variant="outline">{AGENT_STRATEGIES[name.toLowerCase()] ?? "standard"}</Badge>
            <Badge variant={member.delinquent ? "destructive" : member.hasWon ? "default" : "secondary"}>
              {member.delinquent ? "delinquent" : member.hasWon ? "funded" : "active"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="truncate font-mono text-xs text-muted-foreground">{ensLabel}</p>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Contributed</p>
              <p className="font-mono text-sm">{formatHbar(member.contributed)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Received</p>
              <p className="font-mono text-sm">{formatHbar(member.received)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Repayments</p>
              <p className="font-mono text-sm">{member.repayments.toString()}</p>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Credit score</span>
              <span className="font-mono">{score?.toString() ?? "—"}</span>
            </div>
            <Progress value={pct} className="h-1.5" />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="min-w-0 truncate font-mono">{shortAddress(member.wallet)}</span>
            <span className="shrink-0">stake {formatHbar(member.stake)} HBAR</span>
          </div>
          <Button variant="outline" size="sm" className="w-full" asChild>
            <Link to={`/agents/${name}`}>
              View agent <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    </motion.div>
  );
}

export function BidBar({ name, bid }: { name: string; bid: bigint }) {
  const pct = Math.max(0, Math.min(100, Number(bid) / 100));
  const label = displayAgent(name);
  return (
    <div className="bid-row">
      <span className="bid-name min-w-0" title={name}>
        <AgentMark name={name} size={22} />
        <span className="truncate">{label}</span>
      </span>
      <div
        className="bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={`${label} bid ${pct}%`}
      >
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
  if (entries.length === 0) return <p className="muted">No events in this round.</p>;
  return (
    <ul className="log">
      {entries.map((e, i) => (
        <li key={`${e.consensusTimestamp}-${i}`}>
          <span className={`tag ${e.type}`}>{e.type}</span>
          <span className="log-agent" title={e.agent ?? undefined}>{displayAgent(e.agent)}</span>
          <span className="log-detail">
            {e.type === "decision"
              ? `${e.finalAction ?? e.action ?? "decide"} (${e.decisionSource ?? "policy"}${e.policyApproved === false ? " · REJECTED" : ""}) — ${truncate(e.rejectionReason || e.reasoning || e.memo || "", 140)}`
              : e.amount
                ? `${formatTinybarValue(e.amount)}${e.classification ? ` [${e.classification}]` : ""}`
                : e.discountBps
                  ? `${e.discountBps / 100}%`
                  : ""}
          </span>
          <span className="log-ts">{formatConsensusTime(e.consensusTimestamp)}</span>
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
