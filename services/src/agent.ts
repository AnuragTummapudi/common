import { config, loadAgents, loadOwner, type AgentConfig } from "./lib/config.js";
import { privateKeyToAccount } from "viem/accounts";
import { decideBid, decideBorrow, decideRepay } from "./lib/decision.js";
import {
  advanceFeeBps,
  advanceOf,
  bid,
  closeAuction,
  contribute,
  creditScore,
  maxAdvance,
  openAuction,
  readPool,
  repayAdvance,
  requestAdvance,
  withdraw,
} from "./lib/pool.js";
import { submitAudit } from "./lib/hcs.js";
import { hashscanTx } from "./lib/hedera.js";

interface Stats {
  agent: string;
  revenueTinybar: string;
  calls: number;
}

async function statsFor(agent: AgentConfig): Promise<Stats> {
  const res = await fetch(`http://localhost:${agent.port}/stats`);
  if (!res.ok) throw new Error(`stats failed for ${agent.name}`);
  return (await res.json()) as Stats;
}

export function bidFor(agent: AgentConfig): number {
  const raw = Math.round((agent.upgradeRoi - 1) * 10_000 * 0.8);
  return Math.min(5_000, Math.max(0, raw));
}

export async function contributeRevenue(agent: AgentConfig): Promise<bigint> {
  const stats = await statsFor(agent);
  const revenue = BigInt(stats.revenueTinybar);
  const share = (revenue * BigInt(config.contributionBps)) / 10_000n;
  if (share === 0n) return 0n;
  const hash = await contribute(agent.privateKey, share);
  await submitAudit(agent.accountId, agent.privateKey, {
    type: "contribution",
    agent: agent.name,
    amount: share.toString(),
    tx: hash,
  });
  console.log(`[contribute] ${agent.name} ${share} tinybar tx=${hashscanTx(hash)}`);
  return share;
}

export async function placeBids(agents: AgentConfig[]): Promise<void> {
  const pool = await readPool();
  if (!pool.auctionOpen) {
    console.log("[bid] auction not open, skipping");
    return;
  }
  for (const agent of agents) {
    const discount = bidFor(agent);
    const decision = decideBid(agent.name, discount, pool.pot, agent.upgradeRoi);
    await submitAudit(agent.accountId, agent.privateKey, {
      type: "decision",
      agent: agent.name,
      action: decision.action,
      reasoning: decision.reasoning,
      inputs: decision.inputs,
    });
    if (decision.action !== "bid") {
      console.log(`[decision] ${agent.name} skipped: ${decision.reasoning}`);
      continue;
    }
    const hash = await bid(agent.privateKey, discount);
    await submitAudit(agent.accountId, agent.privateKey, {
      type: "bid",
      agent: agent.name,
      discountBps: discount,
      tx: hash,
    });
    console.log(`[bid] ${agent.name} ${discount} bps tx=${hashscanTx(hash)}`);
  }
}

export async function settle(agents: AgentConfig[]): Promise<void> {
  const owner = loadOwner();
  const pool = await readPool();
  if (pool.auctionOpen) {
    await closeAuction(owner.privateKey);
    console.log("[auction] closed");
  }
  const after = await readPool();
  if (after.winner === "0x0000000000000000000000000000000000000000") {
    console.log("[auction] no winner");
    return;
  }
  for (const agent of agents) {
    try {
      const hash = await withdraw(agent.privateKey);
      await submitAudit(agent.accountId, agent.privateKey, {
        type: "payout",
        agent: agent.name,
        amount: after.payout.toString(),
        tx: hash,
      });
      console.log(`[payout] ${agent.name} withdrew ${after.payout} tinybar tx=${hashscanTx(hash)}`);
      return;
    } catch {
      // not the winner
    }
  }
  console.log(`[payout] winner ${after.winner} is not one of the configured agents`);
}

async function main() {
  const agents = loadAgents();
  const owner = loadOwner();
  for (const agent of agents) await contributeRevenue(agent);
  const pool = await readPool();
  if (!pool.auctionOpen && pool.pot > 0n) {
    const hash = await openAuction(owner.privateKey);
    console.log(`[auction] opened tx=${hashscanTx(hash)}`);
  }
  await placeBids(agents);
  console.log("[agent] bids placed; run settle after the auction window");
}

export async function takeAdvance(agent: AgentConfig, amount: bigint): Promise<void> {
  const report = await creditReport(agent);
  const pool = await readPool();
  const decision = decideBorrow(agent.name, {
    score: Number(report.score),
    limit: report.limit,
    feeBps: Number(report.feeBps),
    hasActiveAdvance: report.advance[4],
    pot: pool.pot,
  });
  await submitAudit(agent.accountId, agent.privateKey, {
    type: "decision",
    agent: agent.name,
    action: decision.action,
    reasoning: decision.reasoning,
    inputs: decision.inputs,
  });
  if (decision.action !== "borrow") {
    console.log(`[decision] ${agent.name} skipped: ${decision.reasoning}`);
    return;
  }

  const hash = await requestAdvance(agent.privateKey, amount, 3600);
  await submitAudit(agent.accountId, agent.privateKey, {
    type: "advance",
    agent: agent.name,
    amount: amount.toString(),
    tx: hash,
  });
  console.log(`[advance] ${agent.name} borrowed ${amount} tinybar tx=${hashscanTx(hash)}`);
}

export async function repay(agent: AgentConfig, amount: bigint): Promise<void> {
  const decision = decideRepay(agent.name, amount, amount);
  await submitAudit(agent.accountId, agent.privateKey, {
    type: "decision",
    agent: agent.name,
    action: decision.action,
    reasoning: decision.reasoning,
    inputs: decision.inputs,
  });
  if (decision.action !== "repay") {
    console.log(`[decision] ${agent.name} skipped: ${decision.reasoning}`);
    return;
  }

  const hash = await repayAdvance(agent.privateKey, amount);
  await submitAudit(agent.accountId, agent.privateKey, {
    type: "repay",
    agent: agent.name,
    amount: amount.toString(),
    tx: hash,
  });
  console.log(`[repay] ${agent.name} repaid ${amount} tinybar tx=${hashscanTx(hash)}`);
}

export async function creditReport(agent: AgentConfig) {
  const address = privateKeyToAccount(agent.privateKey).address;
  const [score, limit, feeBps, advance] = await Promise.all([
    creditScore(address),
    maxAdvance(address),
    advanceFeeBps(address),
    advanceOf(address),
  ]);
  return { address, score, limit, feeBps, advance };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
