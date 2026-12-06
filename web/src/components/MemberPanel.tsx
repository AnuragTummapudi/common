import { useEffect, useState } from "react";
import { useAccount, useChainId, useReadContract, useWriteContract } from "wagmi";
import { encodeAbiParameters, keccak256, parseEther, toHex } from "viem";
import { Coins, Gavel, HandCoins, LogIn, LogOut, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  formatHbar,
  hederaClient,
  isConfigured,
  poolAbi,
  poolAddress,
  shortAddress,
} from "../lib/chain";
import { useNow } from "../lib/useNow";

type SendFn = () => Promise<`0x${string}`>;

interface StoredBid {
  round: number;
  discountBps: number;
  salt: `0x${string}`;
  revealed: boolean;
}

function scorePct(score: bigint): number {
  return Math.max(0, Math.min(100, (Number(score) - 300) / 5.5));
}

function loadBid(address: `0x${string}`): StoredBid | null {
  try {
    const raw = localStorage.getItem(`common-bid:${address}`);
    return raw ? (JSON.parse(raw) as StoredBid) : null;
  } catch {
    return null;
  }
}

export function MemberPanel({ address }: { address: `0x${string}` }) {
  const now = useNow();
  const [contributeAmount, setContributeAmount] = useState("0.001");
  const [borrowAmount, setBorrowAmount] = useState("");
  const [discountPct, setDiscountPct] = useState("40");
  const [storedBid, setStoredBid] = useState<StoredBid | null>(null);

  const { writeContractAsync } = useWriteContract();

  useEffect(() => {
    setStoredBid(loadBid(address));
  }, [address]);

  const reads = {
    enabled: isConfigured && !!address,
    refetchInterval: 8000,
  } as const;

  const round = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "round", query: reads });
  const pot = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "pot", query: reads });
  const payout = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "payout", query: reads });
  const auctionOpen = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "auctionOpen", query: reads });
  const commitEndsAt = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "commitEndsAt", query: reads });
  const revealEndsAt = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "revealEndsAt", query: reads });

  const member = useReadContract({
    abi: poolAbi,
    address: poolAddress,
    functionName: "getMember",
    args: [address],
    query: reads,
  });
  const stake = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "stakeOf", args: [address], query: reads });
  const joinStake = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "joinStake", query: reads });
  const score = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "creditScore", args: [address], query: reads });
  const limit = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "maxAdvance", args: [address], query: reads });
  const feeBps = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "advanceFeeBps", args: [address], query: reads });
  const advance = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "advanceOf", args: [address], query: reads });
  const onchainBid = useReadContract({ abi: poolAbi, address: poolAddress, functionName: "getBid", args: [address], query: reads });

  const m = member.data as
    | [boolean, bigint, bigint, bigint, bigint, boolean, boolean]
    | undefined;
  const adv = advance.data as [bigint, bigint, bigint, bigint, boolean] | undefined;

  const active = m?.[0] ?? false;
  const delinquent = m?.[6] ?? false;
  const hasWon = m?.[5] ?? false;
  const advanceActive = adv?.[4] ?? false;
  const owedWei = adv ? adv[0] + adv[1] - adv[2] : 0n;

  const nowSec = Math.floor(now / 1000);
  const phase = !auctionOpen.data
    ? "closed"
    : commitEndsAt.data && nowSec < Number(commitEndsAt.data)
      ? "commit"
      : revealEndsAt.data && nowSec < Number(revealEndsAt.data)
        ? "reveal"
        : "settling";

  const currentRound = round.data ? Number(round.data) : 0;
  const localBidMatches = storedBid && storedBid.round === currentRound && !storedBid.revealed;

  async function refetchAll() {
    await Promise.allSettled([
      member.refetch(),
      stake.refetch(),
      score.refetch(),
      limit.refetch(),
      feeBps.refetch(),
      advance.refetch(),
      onchainBid.refetch(),
      pot.refetch(),
      payout.refetch(),
      auctionOpen.refetch(),
      round.refetch(),
    ]);
  }

  async function send(label: string, fn: SendFn, done?: () => void | Promise<void>) {
    try {
      const hash = await fn();
      toast.loading("Waiting for confirmation…", { id: label });
      const receipt = await hederaClient.waitForTransactionReceipt({ hash });
      toast.dismiss(label);
      if (receipt.status !== "success") throw new Error("Transaction reverted");
      toast.success(label, {
        description: (
          <a
            href={`https://hashscan.io/testnet/transaction/${hash}`}
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            View on HashScan
          </a>
        ),
      });
      await refetchAll();
      await done?.();
    } catch (error) {
      toast.dismiss(label);
      const short = (error as { shortMessage?: string }).shortMessage;
      const message = error instanceof Error ? error.message : "Transaction failed";
      toast.error(short || (message.length > 140 ? "Transaction failed" : message));
    }
  }

  function persistBid(bid: StoredBid) {
    localStorage.setItem(`common-bid:${address}`, JSON.stringify(bid));
    setStoredBid(bid);
  }

  function clearBid() {
    localStorage.removeItem(`common-bid:${address}`);
    setStoredBid(null);
  }

  function onJoin() {
    const value = joinStake.data ?? 10_000_000_000_000_000n;
    send("Joined the pool", () =>
      writeContractAsync({ address: poolAddress, abi: poolAbi, functionName: "join", value }),
    );
  }

  function onContribute() {
    let value: bigint;
    try {
      value = parseEther(contributeAmount);
      if (value <= 0n) throw new Error();
    } catch {
      toast.error("Enter a valid HBAR amount.");
      return;
    }
    send("Contribution sent", () =>
      writeContractAsync({ address: poolAddress, abi: poolAbi, functionName: "contribute", value }),
    );
  }

  function onCommit() {
    const pct = Number(discountPct);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      toast.error("Discount must be between 0 and 100%.");
      return;
    }
    const discountBps = Math.round(pct * 100);
    const salt = keccak256(toHex(crypto.getRandomValues(new Uint8Array(32))));
    const commitment = keccak256(
      encodeAbiParameters(
        [{ type: "uint256" }, { type: "bytes32" }, { type: "address" }, { type: "uint256" }],
        [BigInt(discountBps), salt, address, BigInt(currentRound)],
      ),
    );
    persistBid({ round: currentRound, discountBps, salt, revealed: false });
    send(
      "Bid committed",
      () => writeContractAsync({ address: poolAddress, abi: poolAbi, functionName: "commitBid", args: [commitment] }),
      clearBidOnlyOnFail,
    );
  }

  function clearBidOnlyOnFail() {
    // kept for clarity: if the commit tx failed, the catch in send already toasted;
    // we keep the local bid so the user can retry reveal without losing the salt.
  }

  function onReveal() {
    if (!storedBid) return;
    send(
      "Bid revealed",
      () =>
        writeContractAsync({
          address: poolAddress,
          abi: poolAbi,
          functionName: "revealBid",
          args: [BigInt(storedBid.discountBps), storedBid.salt],
        }),
      () => persistBid({ ...storedBid, revealed: true }),
    );
  }

  function onBorrow() {
    let value: bigint;
    try {
      value = parseEther(borrowAmount);
      if (value <= 0n) throw new Error();
    } catch {
      toast.error("Enter a valid HBAR amount.");
      return;
    }
    if (limit.data && value > limit.data) {
      toast.error("Amount is above your credit limit.");
      return;
    }
    if (stake.data && stake.data * 100n < value) {
      toast.error("Amount is above your collateral (stake × 100).");
      return;
    }
    send(
      "Advance opened",
      () =>
        writeContractAsync({
          address: poolAddress,
          abi: poolAbi,
          functionName: "requestAdvance",
          args: [value, 3600n],
        }),
    );
  }

  function onRepay() {
    send("Advance repaid", () =>
      writeContractAsync({ address: poolAddress, abi: poolAbi, functionName: "repayAdvance", value: owedWei }),
    );
  }

  function onWithdraw() {
    send("Payout withdrawn", () =>
      writeContractAsync({ address: poolAddress, abi: poolAbi, functionName: "withdraw" }),
    );
  }

  function onLeave() {
    send("Left the pool — stake returned", () =>
      writeContractAsync({ address: poolAddress, abi: poolAbi, functionName: "leave" }),
    );
  }

  return (
    <div className="space-y-8">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="font-mono text-base">{shortAddress(address)}</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              {active ? "Pool member" : "Not a member yet"} · {isConfigured ? "Hedera testnet" : "demo"}
            </p>
          </div>
          <Badge variant={delinquent ? "destructive" : hasWon ? "default" : active ? "success" : "secondary"}>
            {delinquent ? "delinquent" : hasWon ? "funded" : active ? "active" : "outside"}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Score</p>
              <p className="font-mono text-xl">{score.data?.toString() ?? "—"}</p>
              <Progress value={score.data ? scorePct(score.data) : 0} className="mt-1.5 h-1.5" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Limit</p>
              <p className="font-mono text-xl">
                {limit.data && limit.data > 0n ? formatHbar(limit.data) : "—"}
                {limit.data && limit.data > 0n ? (
                  <span className="ml-1 text-xs text-muted-foreground">HBAR</span>
                ) : null}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Fee</p>
              <p className="font-mono text-xl">
                {feeBps.data && feeBps.data > 0n ? `${Number(feeBps.data) / 100}%` : "—"}
              </p>
            </div>
          </div>
          <Separator />
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Contributed</p>
              <p className="font-mono text-sm">{m ? formatHbar(m[1]) : "—"}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Received</p>
              <p className="font-mono text-sm">{m ? formatHbar(m[2]) : "—"}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Repayments</p>
              <p className="font-mono text-sm">{m ? m[3].toString() : "—"}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Stake</p>
              <p className="font-mono text-sm">{stake.data ? formatHbar(stake.data) : "—"}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {!active ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <LogIn className="h-4 w-4 text-primary" /> Join the pool
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Membership costs a one-time stake of{" "}
              <span className="font-mono">{joinStake.data ? formatHbar(joinStake.data) : "0.01"} HBAR</span>. The
              stake is collateral: a default forfeits it. You can leave at any time and get it back.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={onJoin}>Join with a stake</Button>
              <a
                className="link"
                href="https://docs.hedera.com/hedera/getting-started/testnet"
                target="_blank"
                rel="noreferrer"
              >
                Get testnet HBAR ↗
              </a>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Coins className="h-4 w-4 text-primary" /> Contribute
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Every HBAR you contribute builds the pot and your credit history. The pot pays{" "}
                <span className="font-mono">{formatHbar(pot.data ?? 0n)} HBAR</span> this round.
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="contribute" className="text-xs text-muted-foreground">
                    Amount (HBAR)
                  </Label>
                  <Input
                    id="contribute"
                    className="w-40 font-mono"
                    value={contributeAmount}
                    onChange={(e) => setContributeAmount(e.target.value)}
                  />
                </div>
                <Button onClick={onContribute}>Contribute</Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Gavel className="h-4 w-4 text-primary" /> Auction — round {currentRound || "—"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {!auctionOpen.data ? (
                <p className="text-sm text-muted-foreground">
                  No auction is open. The pool opens one when the pot passes its minimum.
                </p>
              ) : phase === "commit" ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Commit phase. Your discount is sealed behind a hash until the reveal window opens.
                  </p>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="discount" className="text-xs text-muted-foreground">
                        Discount you want (%)
                      </Label>
                      <Input
                        id="discount"
                        className="w-32 font-mono"
                        value={discountPct}
                        onChange={(e) => setDiscountPct(e.target.value)}
                      />
                    </div>
                    <Button onClick={onCommit}>Commit bid</Button>
                  </div>
                </div>
              ) : phase === "reveal" ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Reveal phase. Publish your discount and salt; only revealed bids can win.
                  </p>
                  {localBidMatches ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <Badge variant="outline" className="font-mono">
                        {storedBid!.discountBps / 100}% sealed
                      </Badge>
                      <Button onClick={onReveal}>Reveal bid</Button>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No local bid for this round. If you committed from another device, bring the
                      same salt.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Reveal closed. The deepest revealed discount wins; the winner is paid{" "}
                  <span className="font-mono">{payout.data ? formatHbar(payout.data) : "—"}</span> HBAR.
                </p>
              )}
              {onchainBid.data && onchainBid.data > 0n ? (
                <p className="text-xs text-muted-foreground">
                  Revealed bid on-chain: <span className="font-mono">{Number(onchainBid.data) / 100}%</span>
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="h-4 w-4 text-primary" /> Credit line
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {advanceActive ? (
                <div className="space-y-3">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Principal</p>
                      <p className="font-mono text-sm">{formatHbar(adv![0])}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Fee</p>
                      <p className="font-mono text-sm">{formatHbar(adv![1])}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Owed</p>
                      <p className="font-mono text-sm">{formatHbar(owedWei)} HBAR</p>
                    </div>
                  </div>
                  <Button onClick={onRepay}>
                    <HandCoins className="h-4 w-4" /> Repay {formatHbar(owedWei)} HBAR
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Borrow against your history. Limit{" "}
                    <span className="font-mono">
                      {limit.data && limit.data > 0n ? formatHbar(limit.data) : "—"} HBAR
                    </span>
                    , fee{" "}
                    <span className="font-mono">
                      {feeBps.data && feeBps.data > 0n ? `${Number(feeBps.data) / 100}%` : "—"}
                    </span>
                    , one-hour term.
                  </p>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="borrow" className="text-xs text-muted-foreground">
                        Amount (HBAR)
                      </Label>
                      <Input
                        id="borrow"
                        className="w-40 font-mono"
                        placeholder={limit.data ? formatHbar(limit.data) : "0"}
                        value={borrowAmount}
                        onChange={(e) => setBorrowAmount(e.target.value)}
                      />
                    </div>
                    <Button onClick={onBorrow}>Open advance</Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <LogOut className="h-4 w-4 text-primary" /> Position
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              {hasWon && (
                <Button variant="outline" onClick={onWithdraw}>
                  Withdraw payout
                </Button>
              )}
              <Button variant="outline" onClick={onLeave}>
                Leave the pool
              </Button>
              <p className="text-xs text-muted-foreground">
                Leaving returns your stake. Your contribution history stays on-chain.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
