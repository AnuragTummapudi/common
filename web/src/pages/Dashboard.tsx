import { useEffect } from "react";
import { Link } from "react-router-dom";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { ArrowUpRight, Gavel, Users, Wallet } from "lucide-react";
import { displayAgent, formatHbar } from "../lib/chain";
import { AGENT_NAMES, agentNameFor, useCommon } from "../lib/useCommon";
import { useNow } from "../lib/useNow";
import { formatConsensusTime } from "../lib/hcs";
import { AgentCard, formatTinybarValue } from "../components/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

function AnimatedNumber({ value, fallback }: { value: number | null; fallback: string }) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => v.toFixed(4));
  const reduce = useReducedMotion();

  useEffect(() => {
    if (value === null) return;
    if (reduce) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, {
      duration: 1.2,
      ease: [0.2, 0.8, 0.2, 1] as const,
    });
    return () => controls.stop();
  }, [mv, value, reduce]);

  if (value === null) return <>{fallback}</>;
  return <motion.span>{text}</motion.span>;
}

export default function Dashboard() {
  const { pool, members, credits, audit } = useCommon();
  const now = useNow();

  const winnerName =
    pool && pool.winner !== "0x0000000000000000000000000000000000000000"
      ? displayAgent(agentNameFor(members, pool.winner))
      : null;

  const remaining = pool?.auctionOpen ? Number(pool.revealEndsAt) * 1000 - now : 0;
  const potValue = pool ? Number(formatHbar(pool.pot)) : null;

  return (
    <TooltipProvider delayDuration={200}>
      <section className="hero">
        <motion.div
          className="hero-main"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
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
            <Button asChild>
              <Link to="/credit">
                Open credit market <ArrowUpRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/how-it-works">How it works</Link>
            </Button>
          </div>
        </motion.div>

        <motion.div
          className="hero-side"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.08, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <Card className="border-0 shadow-none">
            <CardHeader className="p-4 pb-1">
              <CardTitle className="font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Round
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              <p className="font-serif text-3xl leading-none">{pool ? pool.round.toString() : "—"}</p>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-none">
            <CardHeader className="p-4 pb-1">
              <CardTitle className="font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Members
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              <p className="font-serif text-3xl leading-none">{pool ? pool.memberCount.toString() : "—"}</p>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-none">
            <CardHeader className="p-4 pb-1">
              <CardTitle className="font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Auction
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              <p className="font-serif text-3xl leading-none">
                {pool?.auctionOpen ? `${Math.max(0, Math.floor(remaining / 1000))}s` : "closed"}
              </p>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-none">
            <CardHeader className="p-4 pb-1">
              <CardTitle className="font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Last payout
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              <p className="font-serif text-3xl leading-none">
                {pool && pool.payout > 0n ? formatHbar(pool.payout) : "—"}
                {pool && pool.payout > 0n && (
                  <span className="ml-1 font-mono text-[10px] text-muted-foreground">HBAR</span>
                )}
              </p>
            </CardContent>
          </Card>
        </motion.div>
      </section>

      <section className="space-y-5 pt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
              // Members
            </p>
            <h2 className="mt-1 font-serif text-3xl font-normal tracking-[-0.02em]">
              {members.length === 3 ? "The three agents" : `Pool members (${members.length})`}
            </h2>
          </div>
          <p className="text-sm text-muted-foreground">each agent sells one x402 service</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {members.map((m, i) => {
            const name = AGENT_NAMES[i] ?? m.wallet;
            return (
              <AgentCard
                key={m.wallet}
                member={m}
                name={name}
                credit={credits[m.wallet]}
                isWinner={pool?.winner.toLowerCase() === m.wallet.toLowerCase()}
              />
            );
          })}
        </div>
      </section>

      <Separator className="my-10" />

      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
              // Auction
            </p>
            <h2 className="mt-1 font-serif text-3xl font-normal tracking-[-0.02em]">
              Commit → reveal → settle
            </h2>
          </div>
          <p className="font-mono text-xs text-muted-foreground">
            {winnerName
              ? `winner: ${winnerName} at ${Number(pool?.discountBps ?? 0n) / 100}%`
              : pool?.auctionOpen
                ? "bidding open — deepest discount wins"
                : "waiting for bids"}
          </p>
        </div>

        <Card className="border-white/10 bg-[#131313] text-white shadow-[0_22px_60px_rgba(0,0,0,0.24)]">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-[0.12em] text-white/80">
              <Gavel className="h-4 w-4 text-[#d7a762]" /> Live bids
            </CardTitle>
            <Badge variant="outline" className="border-white/20 bg-transparent text-white/75">
              {pool?.auctionOpen ? "open" : "closed"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {members.map((m, i) => {
              const rawName = AGENT_NAMES[i] ?? m.wallet;
              const name = displayAgent(rawName);
              const pct = Math.max(0, Math.min(100, Number(m.bid) / 100));
              return (
                <div key={m.wallet} className="grid grid-cols-[104px_1fr_52px] items-center gap-3 sm:grid-cols-[124px_1fr_56px]">
                  <div className="min-w-0 truncate text-sm capitalize" title={rawName}>
                    {name}
                  </div>
                  <Progress
                    value={pct}
                    className="h-2 bg-white/10 [&>div]:bg-[#d7a762]"
                    aria-label={`${name} bid ${pct}%`}
                  />
                  <span className="text-right font-mono text-xs text-white/80">
                    {Number(m.bid) / 100}%
                  </span>
                </div>
              );
            })}
            <div className="flex justify-between pl-[116px] pr-[64px] text-[10px] text-white/40 sm:pl-[136px] sm:pr-[68px]">
              <span>0%</span>
              <span>25%</span>
              <span>50%</span>
              <span>75%</span>
              <span>100%</span>
            </div>
          </CardContent>
        </Card>
      </section>

      <Separator className="my-10" />

      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
              // Activity
            </p>
            <h2 className="mt-1 font-serif text-3xl font-normal tracking-[-0.02em]">Recent events</h2>
          </div>
          <p className="font-mono text-xs text-muted-foreground">HCS audit log</p>
        </div>

        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Type</TableHead>
                  <TableHead>Agent</TableHead>
                  <TableHead>Detail</TableHead>
                  <TableHead className="pr-6 text-right">Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {audit.slice(0, 6).map((e, i) => {
                  const detail =
                    e.type === "decision"
                      ? `${e.action ?? "decide"} — ${e.reasoning ?? ""}`
                      : e.amount
                        ? formatTinybarValue(e.amount)
                        : e.discountBps
                          ? `${e.discountBps / 100}%`
                          : "—";
                  return (
                    <TableRow key={`${e.consensusTimestamp}-${i}`}>
                      <TableCell className="pl-6">
                        <Badge variant="outline" className="capitalize">
                          {e.type}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[140px] truncate capitalize" title={e.agent ?? undefined}>
                        {displayAgent(e.agent)}
                      </TableCell>
                      <TableCell
                        className="max-w-[520px] whitespace-normal text-muted-foreground"
                        title={detail}
                      >
                        <span className="line-clamp-2">{detail}</span>
                      </TableCell>
                      <TableCell className="pr-6 text-right font-mono text-xs text-muted-foreground">
                        {formatConsensusTime(e.consensusTimestamp)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>

      <div className="mt-10 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" /> {members.length} members
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Wallet className="h-3.5 w-3.5" /> {pool ? formatHbar(pool.pot) : "—"} HBAR pooled
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="cursor-help border-0 bg-transparent p-0 font-mono text-xs text-muted-foreground underline decoration-dotted underline-offset-4 hover:text-foreground"
            >
              How the score is priced
            </button>
          </TooltipTrigger>
          <TooltipContent>
            Score 300–850. Higher scores get a lower advance fee and a larger limit.
          </TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
}
