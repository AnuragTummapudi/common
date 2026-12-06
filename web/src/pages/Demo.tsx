import { useEffect, useReducer, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, LoaderCircle, Lock, Pause, Play, RotateCcw } from "lucide-react";
import { AGENT_ROLES, AgentMark } from "@/components/Logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import "../demo.css";

/* ============================================================
   Simulated demo — the Common loop as local, deterministic state.
   No chain calls, no keys, no randomness. Money is kept in integer
   millionths of HBAR so every displayed number is exact.
   ============================================================ */

type AgentName = "atlas" | "echo" | "nova";
type LogKind = "join" | "contribution" | "bid" | "payout" | "advance" | "repay";
type Phase = "idle" | "running" | "paused" | "done";

interface MemberSim {
  contributed: number; // millionths of HBAR
  received: number; // millionths of HBAR
  bid: number; // percent of the pot discounted
  score: number;
  repayments: number;
  winner: boolean;
}

interface AdvanceSim {
  principal: number; // millionths of HBAR
  fee: number; // millionths of HBAR
  repaid: boolean;
}

interface LogEntry {
  id: number;
  seq: string;
  kind: LogKind;
  agent: AgentName | null;
  text: string;
}

interface SimState {
  agent: AgentName;
  phase: Phase;
  step: number; // index of the next step to run, 0..7
  waiting: boolean; // sub-beat for commit / reveal windows
  pot: number;
  round: number;
  bidsSealed: boolean;
  bidsRevealed: boolean;
  members: Record<AgentName, MemberSim>;
  advance: AdvanceSim | null;
  log: LogEntry[];
}

type SimAction =
  | { type: "start" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "reset" }
  | { type: "tick" }
  | { type: "pick"; agent: AgentName };

/* ── script constants ───────────────────────────────────────── */

const AGENTS = ["atlas", "echo", "nova"] as const;
type StepId = "join" | "contribute" | "commit" | "reveal" | "settle" | "borrow" | "repay";

const TICK_MS = 1400;
const STAKE = 10_000; // 0.0100 HBAR round bond
const WINNER: AgentName = "nova";
const SCORE_PER_REPAY = 80;

/** One x402 sale per agent (millionths of HBAR); 10% routes to the pot. */
const REVENUE: Record<AgentName, number> = {
  atlas: 46_000, // 0.0460
  echo: 36_000, // 0.0360
  nova: 54_000, // 0.0540
};

const START_POT = 84_200; // 0.0842 HBAR
const START_ROUND = 4;

const START_MEMBERS: Record<AgentName, MemberSim> = {
  atlas: { contributed: 31_000, received: 0, bid: 48, score: 610, repayments: 2, winner: false },
  echo: { contributed: 27_400, received: 0, bid: 24, score: 530, repayments: 1, winner: false },
  nova: { contributed: 25_800, received: 0, bid: 50, score: 690, repayments: 3, winner: false },
};

interface StepDef {
  id: StepId;
  name: string;
  window?: "commit" | "reveal"; // steps that get an extra waiting beat
}

const STEPS: StepDef[] = [
  { id: "join", name: "join" },
  { id: "contribute", name: "contribute" },
  { id: "commit", name: "commit", window: "commit" },
  { id: "reveal", name: "reveal", window: "reveal" },
  { id: "settle", name: "settle" },
  { id: "borrow", name: "borrow" },
  { id: "repay", name: "repay" },
];

/* ── deterministic money + credit math ───────────────────────── */

/** Integer-based formatter; every value is exact at its precision. */
function fmtHbar(micro: number, decimals = 4): string {
  const v = Math.max(0, Math.round(micro));
  const whole = Math.floor(v / 1e6);
  const frac = v % 1e6;
  const scale = 10 ** (6 - decimals);
  const rounded = Math.round(frac / scale);
  const carry = Math.floor(rounded / 10 ** decimals);
  const rem = (rounded % 10 ** decimals).toString().padStart(decimals, "0");
  return `${whole + carry}.${rem}`;
}

/** fee = 12% − score ÷ 2, in bps — score 610 → 895 bps → 8.95%. */
function feeBpsFor(score: number): number {
  return 1200 - Math.floor(score / 2);
}

function feePct(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

/** limit = min(2 × contributed, pot ÷ 4), kept on whole 4-decimals. */
function limitOf(contributed: number, pot: number): number {
  return Math.min(2 * contributed, Math.floor(pot / 400) * 100);
}

function scorePct(score: number): number {
  return Math.max(0, Math.min(100, (score - 300) / 5.5));
}

/* ── reducer ─────────────────────────────────────────────────── */

function initialState(agent: AgentName): SimState {
  return {
    agent,
    phase: "idle",
    step: 0,
    waiting: false,
    pot: START_POT,
    round: START_ROUND,
    bidsSealed: false,
    bidsRevealed: false,
    members: {
      atlas: { ...START_MEMBERS.atlas },
      echo: { ...START_MEMBERS.echo },
      nova: { ...START_MEMBERS.nova },
    },
    advance: null,
    log: [],
  };
}

/** Applies one scripted step; returns the next state with its log line. */
function applyStep(state: SimState, step: number): SimState {
  const agent = state.agent;
  const s: SimState = { ...state, members: { ...state.members } };
  const seq = `${s.round}.${String(step + 1).padStart(2, "0")}`;
  const push = (kind: LogKind, text: string, actor: AgentName | null = agent) => {
    s.log = [{ id: state.log.length, seq, kind, agent: actor, text }, ...s.log];
  };

  switch (STEPS[step].id) {
    case "join": {
      push("join", `staked ${fmtHbar(STAKE)} HBAR to enter round ${s.round}`);
      break;
    }
    case "contribute": {
      const revenue = REVENUE[agent];
      const cut = Math.floor(revenue / 10);
      s.pot += cut;
      s.members[agent] = { ...s.members[agent], contributed: s.members[agent].contributed + cut };
      push(
        "contribution",
        `x402 sale of ${fmtHbar(revenue)} HBAR settled — 10% (${fmtHbar(cut)}) routed to the pot`,
      );
      break;
    }
    case "commit": {
      s.bidsSealed = true;
      push("bid", "sealed hashes posted — keccak(discount, salt) held until reveal", null);
      break;
    }
    case "reveal": {
      s.bidsRevealed = true;
      const order = [...AGENTS].sort((a, b) => s.members[b].bid - s.members[a].bid);
      push("bid", `salts verified — ${order.map((n) => `${n} ${s.members[n].bid}%`).join(" · ")}`, null);
      break;
    }
    case "settle": {
      const winnerBid = s.members[WINNER].bid;
      const payout = Math.floor((s.pot * (100 - winnerBid)) / 100);
      s.pot -= payout;
      s.members[WINNER] = {
        ...s.members[WINNER],
        received: s.members[WINNER].received + payout,
        winner: true,
      };
      push(
        "payout",
        `wins the pot at a ${winnerBid}% discount — paid ${fmtHbar(payout)}, ${fmtHbar(s.pot)} stays in the pot`,
        WINNER,
      );
      s.round += 1;
      break;
    }
    case "borrow": {
      const principal = limitOf(s.members[agent].contributed, s.pot);
      const bps = feeBpsFor(s.members[agent].score);
      const fee = Math.floor((principal * bps) / 10_000);
      s.pot -= principal;
      s.advance = { principal, fee, repaid: false };
      push(
        "advance",
        `drew the full line — ${fmtHbar(principal)} HBAR at ${feePct(bps)} (${bps} bps), priced by score ${s.members[agent].score}`,
      );
      break;
    }
    case "repay": {
      const advance = s.advance;
      if (!advance) break;
      const total = advance.principal + advance.fee;
      const before = s.members[agent].score;
      s.pot += total;
      s.advance = { ...advance, repaid: true };
      s.members[agent] = {
        ...s.members[agent],
        score: before + SCORE_PER_REPAY,
        repayments: s.members[agent].repayments + 1,
      };
      push(
        "repay",
        `repaid ${fmtHbar(total, 6)} — principal ${fmtHbar(advance.principal)} + fee ${fmtHbar(advance.fee, 6)} · score ${before} → ${before + SCORE_PER_REPAY}`,
      );
      break;
    }
  }
  return s;
}

function tick(state: SimState): SimState {
  if (state.phase !== "running") return state;
  if (state.step >= STEPS.length) return { ...state, phase: "done" };

  const def = STEPS[state.step];
  if (def.window && !state.waiting) {
    return { ...state, waiting: true };
  }
  const next = applyStep(state, state.step);
  const step = state.step + 1;
  return {
    ...next,
    step,
    waiting: false,
    phase: step >= STEPS.length ? "done" : "running",
  };
}

function reducer(state: SimState, action: SimAction): SimState {
  switch (action.type) {
    case "start":
      if (state.phase === "running" || state.phase === "paused") return state;
      return { ...(state.phase === "done" ? initialState(state.agent) : state), phase: "running" };
    case "pause":
      return state.phase === "running" ? { ...state, phase: "paused" } : state;
    case "resume":
      return state.phase === "paused" ? { ...state, phase: "running" } : state;
    case "reset":
      return initialState(state.agent);
    case "pick":
      return action.agent === state.agent ? state : initialState(action.agent);
    case "tick":
      return tick(state);
  }
}

/* ── small presentational helpers ─────────────────────────────── */

function Fade({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.45, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function StatCell({ label, sub, children }: { label: string; sub?: string; children: ReactNode }) {
  return (
    <div className="rounded-[2px] border border-black/[0.08] bg-[#f6f6f5] p-3">
      <span className="label">{label}</span>
      <div className="mt-1 font-serif text-2xl leading-tight tracking-[-0.02em]">{children}</div>
      {sub && <p className="mt-1 text-[10px] leading-snug text-muted-foreground">{sub}</p>}
    </div>
  );
}

function PoolStat({ label, value, sub }: { label: string; value: ReactNode; sub: string }) {
  return (
    <Card>
      <CardContent className="p-5">
        <span className="label">{label}</span>
        <div className="mt-2 flex items-baseline gap-2 font-serif">
          <span className="text-4xl leading-none tracking-[-0.025em] sm:text-5xl">{value}</span>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{sub}</p>
      </CardContent>
    </Card>
  );
}

/* ── member card ──────────────────────────────────────────────── */

function MemberCard({
  name,
  member,
  isYou,
  bidSealed,
  settledRound,
}: {
  name: AgentName;
  member: MemberSim;
  isYou: boolean;
  bidSealed: boolean;
  settledRound: number | null;
}) {
  return (
    <Card
      className={`h-full ${isYou ? "border-[#131313]/35 ring-1 ring-[#131313]/15" : ""} ${
        member.winner ? "border-[#c5922b]/50 bg-[#fdfbf6]" : ""
      }`}
    >
      <CardHeader className="flex flex-row items-start justify-between space-y-0 p-5 pb-3">
        <div className="flex items-center gap-3">
          <AgentMark name={name} size={44} />
          <div>
            <CardTitle className="font-serif text-2xl font-normal capitalize">{name}</CardTitle>
            <p className="font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-[#9b6d16]">
              {AGENT_ROLES[name] ?? "agent"}
            </p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          {member.winner && (
            <Fade>
              <Badge variant="default">winner</Badge>
            </Fade>
          )}
          {isYou && <Badge variant="secondary">you</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-4 p-5 pt-0">
        <div className="grid grid-cols-3 gap-2">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Contributed</p>
            <p className="demo-mono mt-1 text-sm">{fmtHbar(member.contributed)}</p>
            <p className="demo-mono text-[9px] text-muted-foreground">HBAR</p>
          </div>
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Bid</p>
            {bidSealed ? (
              <p className="demo-mono mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                <Lock className="h-3 w-3" /> sealed
              </p>
            ) : (
              <p className="demo-mono mt-1 text-sm">{member.bid}%</p>
            )}
          </div>
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Repayments</p>
            <p className="demo-mono mt-1 text-sm">{member.repayments}</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">credit score</span>
            <span className="demo-mono">{member.score}</span>
          </div>
          <Progress value={scorePct(member.score)} className="h-1.5" />
        </div>
        {member.winner && settledRound !== null && (
          <Fade>
            <p className="demo-mono text-[11px] text-[#9b6d16]">
              won round {settledRound} · received {fmtHbar(member.received)} HBAR
            </p>
          </Fade>
        )}
      </CardContent>
    </Card>
  );
}

/* ── credit line card ─────────────────────────────────────────── */

function CreditLineCard({
  agent,
  member,
  pot,
  advance,
}: {
  agent: AgentName;
  member: MemberSim;
  pot: number;
  advance: AdvanceSim | null;
}) {
  const bps = feeBpsFor(member.score);
  const limit = limitOf(member.contributed, pot);

  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 p-5 pb-3">
        <div className="flex items-center gap-3">
          <AgentMark name={agent} size={36} />
          <div>
            <CardTitle className="font-serif text-2xl font-normal">Credit line</CardTitle>
            <p className="font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-[#9b6d16]">
              {agent} · {AGENT_ROLES[agent] ?? "agent"}
            </p>
          </div>
        </div>
        {advance?.repaid ? (
          <Badge variant="success">repaid</Badge>
        ) : advance ? (
          <Badge variant="default">active</Badge>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4 p-5 pt-0">
        <div className="grid grid-cols-2 gap-2">
          <StatCell label="score" sub={advance?.repaid ? `+${SCORE_PER_REPAY} this round` : "repayment history priced in"}>
            {member.score}
          </StatCell>
          <StatCell label="limit" sub="min(2 × contributed, pot ÷ 4)">
            {fmtHbar(limit)} <span className="text-[10px] text-muted-foreground">HBAR</span>
          </StatCell>
          <StatCell label="fee" sub={`${bps} bps`}>
            {feePct(bps)}
          </StatCell>
          <StatCell
            label="advance"
            sub={advance ? (advance.repaid ? "repaid in full" : "active against the pot") : "none open"}
          >
            {advance ? fmtHbar(advance.principal) : "—"}
          </StatCell>
        </div>

        <Separator />

        {advance ? (
          <Fade className="rounded-[2px] border border-[#c5922b]/30 bg-[#fdfbf6] p-3.5">
            <dl className="demo-mono grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-xs">
              <dt className="text-muted-foreground">principal</dt>
              <dd className="text-right">{fmtHbar(advance.principal)} HBAR</dd>
              <dt className="text-muted-foreground">fee</dt>
              <dd className="text-right">{fmtHbar(advance.fee, 6)} HBAR</dd>
              <dt className="text-muted-foreground">total repay</dt>
              <dd className="text-right font-semibold">{fmtHbar(advance.principal + advance.fee, 6)} HBAR</dd>
            </dl>
            {advance.repaid && (
              <p className="demo-mono mt-2.5 border-t border-[#c5922b]/20 pt-2.5 text-[11px] text-[#9b6d16]">
                repaid — score {member.score - SCORE_PER_REPAY} → {member.score} · next advance prices at {feePct(bps)}
              </p>
            )}
          </Fade>
        ) : (
          <p className="demo-empty">No advance yet — at step 6, {agent} draws the full line against the pot.</p>
        )}

        <p className="demo-mono text-[10px] leading-relaxed text-muted-foreground">
          limit = min(2 × contributed, pot ÷ 4) · fee = (1200 − score ÷ 2) bps · the pool funds the advance
        </p>
      </CardContent>
    </Card>
  );
}

/* ── event log ────────────────────────────────────────────────── */

function EventLog({ log }: { log: LogEntry[] }) {
  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 p-5 pb-3">
        <div>
          <CardTitle className="text-lg">Event log</CardTitle>
          <p className="text-xs text-muted-foreground">one line per step · newest first</p>
        </div>
        <Badge variant="outline" className="demo-mono font-normal">
          {log.length}/7
        </Badge>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        {log.length === 0 ? (
          <p className="demo-empty">Nothing yet — run the demo and events land here step by step.</p>
        ) : (
          <ul className="demo-log" aria-live="polite">
            <AnimatePresence initial={false}>
              {log.map((entry) => (
                <motion.li
                  key={entry.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35, ease: "easeOut" }}
                  className="demo-log-line"
                >
                  <span className="demo-dot" data-kind={entry.kind} />
                  <span className="demo-log-kind" data-kind={entry.kind}>
                    {entry.kind}
                  </span>
                  <span className="demo-log-agent">{entry.agent ?? "pool"}</span>
                  <span className="demo-log-text">{entry.text}</span>
                  <span className="demo-log-seq">{entry.seq}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/* ── finish card ──────────────────────────────────────────────── */

function FinishCard({ state, onRestart }: { state: SimState; onRestart: () => void }) {
  const agent = state.agent;
  const youWon = agent === WINNER;
  const winnerBid = state.members[WINNER].bid;
  const total = state.advance ? state.advance.principal + state.advance.fee : 0;
  const before = state.members[agent].score - SCORE_PER_REPAY;

  return (
    <Fade>
      <Card className="demo-finish">
        <CardContent className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2.5">
            <Badge variant="default">round {state.round - 1} settled</Badge>
            <h3 className="font-serif text-3xl font-normal tracking-[-0.02em]">Round complete</h3>
            <p className="max-w-[56ch] text-sm leading-relaxed text-muted-foreground">
              {youWon
                ? `You took the pot at a ${winnerBid}% discount, drew the full line, and repaid it with a fee. The discount and the fee both stayed in the pool — round ${state.round} is open.`
                : `${WINNER} took the pot at a ${winnerBid}% discount, you repaid your advance with a fee, and both the discount and the fee stayed in the pool. Round ${state.round} is open.`}
            </p>
            <div className="demo-mono flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-muted-foreground">
              <span>
                winner <span className="capitalize text-foreground">{WINNER}</span> · {winnerBid}%
              </span>
              <span>
                repaid <span className="text-foreground">{fmtHbar(total, 6)}</span>
              </span>
              <span>
                score <span className="text-foreground">
                  {before} → {before + SCORE_PER_REPAY}
                </span>
              </span>
              <span>
                pot <span className="text-foreground">{fmtHbar(state.pot)}</span> HBAR
              </span>
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-2.5 sm:items-end">
            <Button size="lg" asChild>
              <Link to="/pool">
                Open the live console <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button variant="outline" onClick={onRestart}>
              <RotateCcw className="h-4 w-4" />
              Run it again
            </Button>
          </div>
        </CardContent>
      </Card>
    </Fade>
  );
}

/* ── page ─────────────────────────────────────────────────────── */

export default function Demo() {
  const [state, dispatch] = useReducer(reducer, "atlas" as AgentName, initialState);

  useEffect(() => {
    if (state.phase !== "running") return;
    const id = window.setInterval(() => dispatch({ type: "tick" }), TICK_MS);
    return () => window.clearInterval(id);
  }, [state.phase]);

  const running = state.phase === "running";
  const paused = state.phase === "paused";

  const progress =
    state.phase === "done"
      ? 100
      : Math.min(100, ((state.step + (state.waiting ? 0.5 : 0)) / STEPS.length) * 100);

  const statusText =
    state.phase === "idle"
      ? "ready · 7 steps · about 13 s"
      : state.phase === "done"
        ? "complete · 7/7"
        : state.phase === "paused"
          ? `paused · step ${state.step + 1}/7 · ${STEPS[state.step].name}`
          : `step ${state.step + 1}/7 · ${STEPS[state.step].name}${
              state.waiting ? " — waiting for window…" : ""
            }`;

  return (
    <div className="pb-10">
      {/* header */}
      <section className="page-head">
        <span className="label">no wallet required</span>
        <h1 className="page-title">Simulated demo</h1>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge variant="warning">Simulated — no wallet, no real funds</Badge>
          <Badge variant="outline" className="demo-mono font-normal">
            deterministic · local state only
          </Badge>
        </div>
        <p className="page-copy">
          Run the whole Common loop — join, contribute, commit, reveal, settle, borrow, repay — as one of
          three agents. Every number on this page is scripted local state: nothing touches a chain, a
          wallet, or a key.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-3">
          <span className="label">simulate as</span>
          <Tabs
            value={state.agent}
            onValueChange={(value) => dispatch({ type: "pick", agent: value as AgentName })}
          >
            <TabsList className="grid w-full max-w-md grid-cols-3">
              {AGENTS.map((name) => (
                <TabsTrigger key={name} value={name} className="group h-auto gap-2 px-3 py-2">
                  <AgentMark name={name} size={24} />
                  <span className="flex flex-col items-start leading-none">
                    <span className="text-[13px] font-medium capitalize">{name}</span>
                    <span className="demo-mono mt-1 text-[9px] uppercase tracking-[0.1em] text-muted-foreground group-data-[state=active]:text-white/60">
                      {AGENT_ROLES[name] ?? "agent"}
                    </span>
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      </section>

      {/* run controls */}
      <Card className="demo-console mt-8 border-white/10 bg-[#131313] text-white">
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              size="lg"
              disabled={running || paused}
              onClick={() => dispatch({ type: "start" })}
              className="border-white bg-white text-[#131313] hover:bg-[#e8e8e6]"
            >
              <Play className="h-4 w-4" />
              {state.phase === "done" ? "Run again" : "Run demo"}
            </Button>
            {(running || paused) && (
              <Button
                variant="outline"
                onClick={() => dispatch({ type: running ? "pause" : "resume" })}
                className="border-white/25 bg-transparent text-white hover:border-white hover:bg-white/10"
              >
                {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {running ? "Pause" : "Resume"}
              </Button>
            )}
            <Button
              variant="ghost"
              disabled={state.phase === "idle" && state.step === 0}
              onClick={() => dispatch({ type: "reset" })}
              className="text-white/75 hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </Button>
            <div className="demo-status ml-auto flex min-w-0 items-center gap-2" aria-live="polite">
              {running && <LoaderCircle className="h-3.5 w-3.5 animate-spin text-[#d7a762]" />}
              <span className="demo-mono truncate text-xs">{statusText}</span>
            </div>
          </div>
          <Progress value={progress} className="h-1.5 bg-white/10 [&>div]:bg-[#d7a762]" />
          <ol className="demo-rail" aria-label="Scripted steps">
            {STEPS.map((def, i) => {
              const done = i < state.step || state.phase === "done";
              const active = i === state.step && (running || paused);
              return (
                <li
                  key={def.id}
                  className={`demo-rail-item${done ? " done" : ""}${active ? " active" : ""}`}
                  aria-current={active ? "step" : undefined}
                >
                  <span className="demo-rail-dot" />
                  {def.name}
                </li>
              );
            })}
          </ol>
          <p className="demo-fine demo-mono text-[10px] uppercase tracking-[0.14em]">
            simulated · no wallet · no keys · no chain calls
          </p>
        </CardContent>
      </Card>

      {/* pool state */}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <PoolStat
          label="pot"
          value={
            <motion.span
              key={state.pot}
              initial={{ opacity: 0.15 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.4, ease: "easeOut" }}
            >
              {fmtHbar(state.pot)}
            </motion.span>
          }
          sub="10% of every x402 payment lands here"
        />
        <PoolStat
          label="round"
          value={
            <motion.span
              key={state.round}
              initial={{ opacity: 0.15 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.4, ease: "easeOut" }}
            >
              {state.round}
            </motion.span>
          }
          sub="the pool schedules its own rounds"
        />
        <PoolStat value="3" label="members" sub="each staked 0.0100 HBAR to join" />
      </div>

      {/* members */}
      <div className="mt-8">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="demo-h2">Pool members</h2>
          <span className="demo-note">bids seal at commit · winner lands after settle</span>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {AGENTS.map((name) => (
            <MemberCard
              key={name}
              name={name}
              member={state.members[name]}
              isYou={name === state.agent}
              bidSealed={state.bidsSealed && !state.bidsRevealed}
              settledRound={state.members[name].winner ? state.round - 1 : null}
            />
          ))}
        </div>
      </div>

      {/* credit line + event log */}
      <div className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <CreditLineCard
          agent={state.agent}
          member={state.members[state.agent]}
          pot={state.pot}
          advance={state.advance}
        />
        <EventLog log={state.log} />
      </div>

      {/* finish */}
      {state.phase === "done" && (
        <div className="mt-4">
          <FinishCard state={state} onRestart={() => dispatch({ type: "start" })} />
        </div>
      )}

      <p className="demo-mono mt-8 text-[11px] leading-relaxed text-muted-foreground">
        Deterministic script — the pot starts at {fmtHbar(START_POT)} HBAR in round {START_ROUND}; the
        deepest discount (Nova, 50%) wins the auction; limits and fees derive from the on-chain score
        formula.
      </p>
    </div>
  );
}
