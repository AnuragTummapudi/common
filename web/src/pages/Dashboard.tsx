import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowUpRight, Gavel, Users, Wallet } from "lucide-react";
import { formatHbar } from "../lib/chain";
import { AGENT_NAMES, agentNameFor, useCommon } from "../lib/useCommon";
import { useNow } from "../lib/useNow";
import { AgentMark, AGENT_ROLES } from "../components/Logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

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

function scorePct(score?: bigint) {
  if (!score) return 0;
  return Math.max(0, Math.min(100, (Number(score) - 300) / 5.5));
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
        scrollTrigger: { trigger: heroRef.current, start: "top top", end: "bottom top", scrub: true },
      });
      gsap.to(".hero-orbit-wrap", {
        y: -80,
        ease: "none",
        scrollTrigger: { trigger: heroRef.current, start: "top top", end: "bottom top", scrub: true },
      });
    }, heroRef);
    return () => ctx.revert();
  }, []);

  return (
    <TooltipProvider delayDuration={200}>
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
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.1, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <Card className="border-0 shadow-none">
            <CardHeader className="p-4 pb-1">
              <CardTitle className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Round
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              <p className="font-mono text-2xl">{pool ? pool.round.toString() : "—"}</p>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-none">
            <CardHeader className="p-4 pb-1">
              <CardTitle className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Members
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              <p className="font-mono text-2xl">{pool ? pool.memberCount.toString() : "—"}</p>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-none">
            <CardHeader className="p-4 pb-1">
              <CardTitle className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Auction
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              <p className="font-mono text-2xl">
                {pool?.auctionOpen ? `${Math.max(0, Math.floor(remaining / 1000))}s` : "closed"}
              </p>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-none">
            <CardHeader className="p-4 pb-1">
              <CardTitle className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Last payout
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              <p className="font-mono text-2xl">
                {pool ? formatHbar(pool.payout) : "—"}
                <span className="ml-1 text-xs text-muted-foreground">HBAR</span>
              </p>
            </CardContent>
          </Card>

          <Card className="col-span-2 border-0 shadow-none">
            <CardContent className="flex items-center justify-around p-4">
              {AGENT_NAMES.map((name) => (
                <Link key={name} to={`/agents/${name}`} className="hero-roster-item">
                  <AgentMark name={name} size={40} />
                  <span>{name}</span>
                  <em>{AGENT_ROLES[name] ?? "agent"}</em>
                </Link>
              ))}
            </CardContent>
          </Card>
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

      <section className="space-y-5 pt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Members
            </p>
            <h2 className="text-2xl font-semibold tracking-tight">The three agents</h2>
          </div>
          <p className="text-sm text-muted-foreground">each agent sells one x402 service</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {members.map((m, i) => {
            const name = AGENT_NAMES[i] ?? m.wallet;
            const score = credits[m.wallet]?.score;
            const isWinner = pool?.winner.toLowerCase() === m.wallet.toLowerCase();
            return (
              <Card key={m.wallet} className={isWinner ? "border-primary/40 shadow-md" : ""}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div className="flex items-center gap-3">
                    <AgentMark name={name} size={44} />
                    <div>
                      <CardTitle className="text-lg capitalize">{name}</CardTitle>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-primary">
                        {AGENT_ROLES[name] ?? "agent"}
                      </p>
                    </div>
                  </div>
                  <Badge variant={m.delinquent ? "destructive" : m.hasWon ? "default" : "secondary"}>
                    {m.delinquent ? "delinquent" : m.hasWon ? "funded" : "active"}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="font-mono text-xs text-muted-foreground">{name}.common.eth</p>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Contributed</p>
                      <p className="font-mono text-sm">{formatHbar(m.contributed)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Received</p>
                      <p className="font-mono text-sm">{formatHbar(m.received)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Score</p>
                      <p className="font-mono text-sm">{score?.toString() ?? "—"}</p>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Credit score</span>
                      <span className="font-mono">{score?.toString() ?? "—"}</span>
                    </div>
                    <Progress value={scorePct(score)} className="h-1.5" />
                  </div>
                  <Button variant="outline" size="sm" className="w-full" asChild>
                    <Link to={`/agents/${name}`}>
                      View agent <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <Separator className="my-10" />

      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Auction
            </p>
            <h2 className="text-2xl font-semibold tracking-tight">Commit → reveal → settle</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            {winnerName
              ? `winner: ${winnerName} at ${Number(pool?.discountBps ?? 0n) / 100}%`
              : pool?.auctionOpen
                ? "bidding open — deepest discount wins"
                : "waiting for bids"}
          </p>
        </div>

        <Card className="border-white/10 bg-[#0b0b0c] text-white shadow-lg">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2 text-sm font-medium uppercase tracking-[0.12em] text-white/80">
              <Gavel className="h-4 w-4 text-[#9aa0f7]" /> Live bids
            </CardTitle>
            <Badge variant="outline" className="border-white/20 text-white/70">
              {pool?.auctionOpen ? "open" : "closed"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {members.map((m, i) => {
              const name = AGENT_NAMES[i] ?? m.wallet;
              const pct = maxBid > 0n ? Number((m.bid * 100n) / maxBid) : 0;
              return (
                <div key={m.wallet} className="grid grid-cols-[110px_1fr_56px] items-center gap-3">
                  <div className="flex items-center gap-2 text-sm capitalize">
                    <AgentMark name={name} size={20} />
                    {name}
                  </div>
                  <Progress value={pct} className="h-2 bg-white/10" />
                  <span className="text-right font-mono text-xs text-white/80">
                    {Number(m.bid) / 100}%
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </section>

      <Separator className="my-10" />

      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Activity
            </p>
            <h2 className="text-2xl font-semibold tracking-tight">Recent events</h2>
          </div>
          <p className="text-sm text-muted-foreground">HCS audit log</p>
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
                {audit.slice(0, 6).map((e, i) => (
                  <TableRow key={`${e.consensusTimestamp}-${i}`}>
                    <TableCell className="pl-6">
                      <Badge variant="outline" className="capitalize">
                        {e.type}
                      </Badge>
                    </TableCell>
                    <TableCell className="capitalize">{e.agent ?? "—"}</TableCell>
                    <TableCell className="max-w-[520px] truncate text-muted-foreground">
                      {e.type === "decision"
                        ? `${e.action ?? "decide"} — ${e.reasoning ?? ""}`
                        : e.amount
                          ? `${e.amount} tinybar`
                          : e.discountBps
                            ? `${e.discountBps / 100}%`
                            : "—"}
                    </TableCell>
                    <TableCell className="pr-6 text-right font-mono text-xs text-muted-foreground">
                      {e.consensusTimestamp?.split(".")[0] ?? ""}
                    </TableCell>
                  </TableRow>
                ))}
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
            <span className="cursor-help underline decoration-dotted underline-offset-4">
              How the score is priced
            </span>
          </TooltipTrigger>
          <TooltipContent>
            Score 300–850. Higher scores get a lower advance fee and a larger limit.
          </TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
}
