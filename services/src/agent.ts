import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { privateKeyToAccount } from "viem/accounts";
import { keccak256, toHex } from "viem";
import { config, loadAgents, loadOwner, type AgentConfig } from "./lib/config.js";
import { decideBid, decideBorrow, decideRepay } from "./lib/decision.js";
import {
  advanceFeeBps,
  advanceOf,
  assertTxSucceeded,
  closeAuction,
  commitBid,
  computeCommitment,
  contribute,
  creditScore,
  getCommitment,
  getMember,
  hasRevealed,
  maxAdvance,
  openAuction,
  pendingPayout,
  poolAddress,
  readPool,
  repayAdvance,
  requestAdvance,
  revealBid,
  withdraw,
} from "./lib/pool.js";
import { flushLedgerOutbox, recordLedgerEvent } from "./lib/ledger.js";
import { hashscanTx, publicClient } from "./lib/hedera.js";
import { DurableStore, defaultStore } from "./lib/store.js";
import { withRetry } from "./lib/transactions.js";
import { calculateCumulativeContribution, formatTinybarsToHbar, weibarsToTinybars } from "./lib/units.js";

export interface AgentChainState {
  chainNow: bigint;
  potTinybars: bigint;
  round: bigint;
  auctionId: bigint;
  auctionOpen: boolean;
  commitEndsAt: bigint;
  revealEndsAt: bigint;
}

export async function readChainTime(): Promise<bigint> {
  const block = await withRetry(() => publicClient.getBlock());
  return block.timestamp;
}

export async function readAgentSnapshot(): Promise<AgentChainState> {
  const [pool, chainNow] = await Promise.all([readPool(), readChainTime()]);
  return {
    chainNow,
    potTinybars: pool.potTinybars,
    round: pool.round,
    auctionId: pool.auctionId,
    auctionOpen: pool.auctionOpen,
    commitEndsAt: pool.commitEndsAt,
    revealEndsAt: pool.revealEndsAt,
  };
}

export function bidFor(agent: AgentConfig): number {
  const raw = Math.round((agent.upgradeRoi - 1) * 10_000 * 0.8);
  return Math.min(5_000, Math.max(0, raw));
}

export interface ContributeDeps {
  store?: DurableStore;
  getBalanceTinybars?: (address: `0x${string}`) => Promise<bigint>;
  submitContribution?: (agent: AgentConfig, amountTinybars: bigint, opId: string) => Promise<{ hash?: string; status: string }>;
  recordLedger?: typeof recordLedgerEvent;
}

/**
 * Contribute 10% of confirmed settled revenue cumulatively (never double-contributing on restart
 * and preserving fractional basis-point rounding across increments).
 */
export async function contributeRevenue(agent: AgentConfig, deps: ContributeDeps = {}): Promise<bigint> {
  const store = deps.store ?? defaultStore;
  const address = privateKeyToAccount(agent.privateKey).address;
  const rev = store.getAgentRevenue(agent.name);
  const confirmed = store.getConfirmedContribution(agent.name);

  const { totalRequiredTinybars, remainingTinybars } = calculateCumulativeContribution(
    rev.totalTinybars,
    config.contributionBps,
    confirmed,
  );

  if (remainingTinybars === 0n) {
    console.log(`[contribute] ${agent.name} up to date (${confirmed} tinybars confirmed)`);
    return 0n;
  }

  const getBal =
    deps.getBalanceTinybars ??
    (async (addr: `0x${string}`) => weibarsToTinybars(await withRetry(() => publicClient.getBalance({ address: addr })), "floor"));

  const walletBalanceTinybars = await getBal(address);
  if (walletBalanceTinybars <= remainingTinybars) {
    throw new Error(
      `Insufficient operating balance for ${agent.name}: have ${walletBalanceTinybars} tinybars, need > ${remainingTinybars} tinybars`,
    );
  }

  const opId = `contribute:${agent.name}:cum:${totalRequiredTinybars}`;
  const submit =
    deps.submitContribution ??
    (async (ag: AgentConfig, amt: bigint, id: string) => assertTxSucceeded(await contribute(ag.privateKey, amt, id, ag.name)));

  const res = await submit(agent, remainingTinybars, opId);
  if (res.status !== "confirmed" && res.status !== "reconciled") {
    throw new Error(`Contribution ${opId} uncertain (${res.status}); refusing to mark obligation paid`);
  }

  await store.addConfirmedContribution(agent.name, remainingTinybars);

  const ledgerFn = deps.recordLedger ?? recordLedgerEvent;
  await ledgerFn(
    agent.accountId,
    agent.privateKey,
    {
      eventId: `contribution:${opId}`,
      relatedOperationId: opId,
      classification: "pool_contribution",
      agent: agent.name,
      amountTinybars: remainingTinybars,
      tx: res.hash,
      memo: `10% of cumulative ${rev.totalTinybars} tinybars`,
    },
    { store },
  );

  console.log(
    `[contribute] ${agent.name} ${remainingTinybars} tinybars (${formatTinybarsToHbar(remainingTinybars)} HBAR) tx=${res.hash ? hashscanTx(res.hash) : "n/a"}`,
  );
  return remainingTinybars;
}

function deterministicSalt(agent: AgentConfig, auctionId: bigint, round: bigint): `0x${string}` {
  return keccak256(toHex(`${agent.name}:${auctionId.toString()}:${round.toString()}:${config.poolAddress}`));
}

export interface AuctionDeps {
  store?: DurableStore;
  readState?: () => Promise<AgentChainState>;
  computeCommitmentFn?: (discountBps: number, salt: `0x${string}`, bidder: `0x${string}`) => Promise<`0x${string}`>;
  getOnchainCommitment?: (wallet: `0x${string}`) => Promise<`0x${string}`>;
  hasRevealedFn?: (wallet: `0x${string}`) => Promise<boolean>;
  getMemberFn?: (wallet: `0x${string}`) => Promise<readonly [boolean, bigint, bigint, bigint, bigint, boolean, boolean]>;
  submitCommit?: (agent: AgentConfig, commitment: `0x${string}`, opId: string) => Promise<{ hash?: string; status: string }>;
  submitReveal?: (agent: AgentConfig, discountBps: number, salt: `0x${string}`, opId: string) => Promise<{ hash?: string; status: string }>;
  recordLedger?: typeof recordLedgerEvent;
}

export async function commitBids(agents: AgentConfig[], deps: AuctionDeps = {}): Promise<void> {
  const store = deps.store ?? defaultStore;
  const state = await (deps.readState ?? readAgentSnapshot)();
  if (!state.auctionOpen) {
    console.log("[commit] auction not open, skipping");
    return;
  }
  if (state.chainNow >= state.commitEndsAt) {
    console.log("[commit] commit window closed");
    return;
  }

  const ledgerFn = deps.recordLedger ?? recordLedgerEvent;

  for (const agent of agents) {
    const address = privateKeyToAccount(agent.privateKey).address;
    const member = await (deps.getMemberFn ?? getMember)(address);
    const [active, , , , , hasWon, delinquent] = member;
    if (!active || hasWon || delinquent) {
      console.log(`[commit] ${agent.name} ineligible (active=${active}, hasWon=${hasWon}, delinquent=${delinquent})`);
      continue;
    }

    const existingOnchain = await (deps.getOnchainCommitment ?? getCommitment)(address);
    if (existingOnchain !== "0x0000000000000000000000000000000000000000000000000000000000000000") {
      console.log(`[commit] ${agent.name} already committed in auction ${state.auctionId}`);
      continue;
    }

    const discount = bidFor(agent);
    const decision = decideBid(agent.name, discount, state.potTinybars, agent.upgradeRoi);
    await ledgerFn(
      agent.accountId,
      agent.privateKey,
      {
        eventId: `decision:bid:${agent.name}:${state.auctionId}`,
        classification: "audit_event",
        agent: agent.name,
        amountTinybars: 0n,
        memo: decision.reasoning,
        details: { type: "decision", action: decision.action, auctionId: state.auctionId.toString() },
      },
      { store },
    );

    if (decision.action !== "bid") {
      console.log(`[decision] ${agent.name} skipped: ${decision.reasoning}`);
      continue;
    }

    const existingSalt = store.getAuctionSalt(agent.name, state.auctionId);
    const salt = existingSalt?.salt ?? deterministicSalt(agent, state.auctionId, state.round);
    const commitment =
      existingSalt?.commitment ??
      (await (deps.computeCommitmentFn ?? computeCommitment)(discount, salt, address));
    const opId = `commit:${agent.name}:${state.auctionId}`;

    // Persist salt BEFORE submitting transaction so crash/restart never loses reveal material
    await store.saveAuctionSalt({
      agent: agent.name,
      auctionId: state.auctionId.toString(),
      round: state.round.toString(),
      discountBps: discount,
      salt,
      commitment,
      commitOpId: opId,
      status: "prepared",
      updatedAt: Date.now(),
    });

    const res = await (deps.submitCommit ?? ((ag, c, id) => commitBid(ag.privateKey, c, id, ag.name)))(
      agent,
      commitment,
      opId,
    );
    if ((res.status !== "confirmed" && res.status !== "reconciled") || !res.hash) {
      throw new Error(`Commit ${opId} did not confirm (${res.status})`);
    }

    await store.saveAuctionSalt({
      agent: agent.name,
      auctionId: state.auctionId.toString(),
      round: state.round.toString(),
      discountBps: discount,
      salt,
      commitment,
      commitOpId: opId,
      status: "committed",
      updatedAt: Date.now(),
    });

    console.log(`[commit] ${agent.name} ${discount} bps tx=${hashscanTx(res.hash!)}`);
  }
}

export async function revealBids(agents: AgentConfig[], deps: AuctionDeps = {}): Promise<void> {
  const store = deps.store ?? defaultStore;
  const state = await (deps.readState ?? readAgentSnapshot)();
  if (!state.auctionOpen) {
    console.log("[reveal] auction not open, skipping");
    return;
  }
  if (state.chainNow < state.commitEndsAt) {
    console.log("[reveal] commit window still open");
    return;
  }
  if (state.chainNow >= state.revealEndsAt) {
    console.log("[reveal] reveal window closed");
    return;
  }

  for (const agent of agents) {
    const address = privateKeyToAccount(agent.privateKey).address;
    if (await (deps.hasRevealedFn ?? hasRevealed)(address)) {
      console.log(`[reveal] ${agent.name} already revealed in auction ${state.auctionId}`);
      continue;
    }

    const saved = store.getAuctionSalt(agent.name, state.auctionId);
    if (!saved) {
      console.log(`[reveal] ${agent.name} has no persisted commitment for auction ${state.auctionId}, skipping`);
      continue;
    }

    const opId = `reveal:${agent.name}:${state.auctionId}`;
    const res = await (
      deps.submitReveal ?? ((ag, bps, s, id) => revealBid(ag.privateKey, bps, s, id, ag.name))
    )(agent, saved.discountBps, saved.salt, opId);
    if ((res.status !== "confirmed" && res.status !== "reconciled") || !res.hash) {
      throw new Error(`Reveal ${opId} did not confirm (${res.status})`);
    }

    await store.saveAuctionSalt({
      ...saved,
      revealOpId: opId,
      status: "revealed",
      updatedAt: Date.now(),
    });

    console.log(`[reveal] ${agent.name} ${saved.discountBps} bps tx=${hashscanTx(res.hash!)}`);
  }
}

export async function settle(agents: AgentConfig[], store: DurableStore = defaultStore): Promise<void> {
  const owner = loadOwner();
  const state = await readAgentSnapshot();
  if (state.auctionOpen) {
    if (state.chainNow < state.revealEndsAt) {
      console.log("[auction] reveal window still ongoing; cannot settle yet");
      return;
    }
    const closeRes = assertTxSucceeded(await closeAuction(owner.privateKey, `closeAuction:${state.auctionId}`));
    console.log(`[auction] closed tx=${hashscanTx(closeRes.hash)}`);
  }
  await withdrawPendingPayouts(agents, store);
}

export async function withdrawPendingPayouts(agents: AgentConfig[], store: DurableStore = defaultStore): Promise<void> {
  for (const agent of agents) {
    const address = privateKeyToAccount(agent.privateKey).address;
    const owed = await pendingPayout(address);
    if (owed === 0n) continue;

    const opId = `withdraw:${agent.name}:${owed.toString()}:${Date.now()}`;
    const res = assertTxSucceeded(await withdraw(agent.privateKey, opId, agent.name));
    await recordLedgerEvent(
      agent.accountId,
      agent.privateKey,
      {
        eventId: `payout:${res.hash}`,
        relatedOperationId: opId,
        classification: "auction_payout",
        agent: agent.name,
        amountTinybars: owed,
        tx: res.hash,
        memo: "auction payout withdrawn",
      },
      { store },
    );
    console.log(`[payout] ${agent.name} withdrew ${owed} tinybars tx=${hashscanTx(res.hash)}`);
  }
}

export async function creditReport(agent: AgentConfig) {
  const address = privateKeyToAccount(agent.privateKey).address;
  const [score, limitTinybars, feeBps, advance] = await Promise.all([
    creditScore(address),
    maxAdvance(address),
    advanceFeeBps(address),
    advanceOf(address),
  ]);
  return { address, score, limitTinybars, feeBps, advance };
}

export async function takeAdvance(
  agent: AgentConfig,
  amountTinybars: bigint,
  store: DurableStore = defaultStore,
): Promise<void> {
  const report = await creditReport(agent);
  const pool = await readPool();
  const decision = decideBorrow(agent.name, {
    score: Number(report.score),
    limit: report.limitTinybars,
    feeBps: Number(report.feeBps),
    hasActiveAdvance: report.advance[4],
    pot: pool.potTinybars,
  });

  await recordLedgerEvent(
    agent.accountId,
    agent.privateKey,
    {
      eventId: `decision:borrow:${agent.name}:${Date.now()}`,
      classification: "audit_event",
      agent: agent.name,
      amountTinybars: 0n,
      memo: decision.reasoning,
      details: { type: "decision", action: decision.action },
    },
    { store },
  );

  if (decision.action !== "borrow") {
    console.log(`[decision] ${agent.name} skipped: ${decision.reasoning}`);
    return;
  }

  const opId = `advance:${agent.name}:${amountTinybars}:${pool.round}`;
  const res = assertTxSucceeded(await requestAdvance(agent.privateKey, amountTinybars, 3600, opId, agent.name));

  await recordLedgerEvent(
    agent.accountId,
    agent.privateKey,
    {
      eventId: `advance:${res.hash}`,
      relatedOperationId: opId,
      classification: "loan_principal_received",
      agent: agent.name,
      amountTinybars,
      tx: res.hash,
      memo: "advance principal received",
    },
    { store },
  );
  console.log(`[advance] ${agent.name} borrowed ${amountTinybars} tinybars tx=${hashscanTx(res.hash)}`);
}

export async function repay(
  agent: AgentConfig,
  amountTinybars?: bigint,
  store: DurableStore = defaultStore,
): Promise<void> {
  const address = privateKeyToAccount(agent.privateKey).address;
  const adv = await advanceOf(address);
  if (!adv[4]) {
    console.log(`[repay] ${agent.name} has no active advance`);
    return;
  }
  const [principal, fee, repaid] = adv;
  const owed = principal + fee - repaid;
  const toPay = amountTinybars ?? owed;
  const balTinybars = weibarsToTinybars(await withRetry(() => publicClient.getBalance({ address })), "floor");

  const decision = decideRepay(agent.name, toPay, balTinybars);
  await recordLedgerEvent(
    agent.accountId,
    agent.privateKey,
    {
      eventId: `decision:repay:${agent.name}:${Date.now()}`,
      classification: "audit_event",
      agent: agent.name,
      amountTinybars: 0n,
      memo: decision.reasoning,
      details: { type: "decision", action: decision.action },
    },
    { store },
  );

  if (decision.action !== "repay") {
    console.log(`[decision] ${agent.name} skipped: ${decision.reasoning}`);
    return;
  }

  const opId = `repay:${agent.name}:${owed}:${adv[3]}`;
  const res = assertTxSucceeded(await repayAdvance(agent.privateKey, toPay, opId, agent.name));

  const principalPart = toPay > principal ? principal : toPay;
  const feePart = toPay > principalPart ? toPay - principalPart : 0n;

  if (principalPart > 0n) {
    await recordLedgerEvent(
      agent.accountId,
      agent.privateKey,
      {
        eventId: `repay:principal:${res.hash}`,
        relatedOperationId: opId,
        classification: "principal_repayment",
        agent: agent.name,
        amountTinybars: principalPart,
        tx: res.hash,
        memo: "advance principal repaid",
      },
      { store },
    );
  }
  if (feePart > 0n) {
    await recordLedgerEvent(
      agent.accountId,
      agent.privateKey,
      {
        eventId: `repay:fee:${res.hash}`,
        relatedOperationId: opId,
        classification: "financing_fee",
        agent: agent.name,
        amountTinybars: feePart,
        tx: res.hash,
        memo: "advance financing fee paid",
      },
      { store },
    );
  }

  console.log(`[repay] ${agent.name} repaid ${toPay} tinybars tx=${hashscanTx(res.hash)}`);
}

async function runCliCommand(cmd: string) {
  const agents = loadAgents();
  const owner = loadOwner();

  for (const agent of agents) {
    await flushLedgerOutbox(agent.accountId, agent.privateKey, agent.name);
  }

  switch (cmd) {
    case "contribute":
      for (const agent of agents) await contributeRevenue(agent);
      break;
    case "commit": {
      const state = await readAgentSnapshot();
      if (!state.auctionOpen && state.potTinybars > 0n) {
        const res = assertTxSucceeded(await openAuction(owner.privateKey, `openAuction:${state.round}`));
        console.log(`[auction] opened tx=${hashscanTx(res.hash)}`);
      }
      await commitBids(agents);
      break;
    }
    case "reveal":
      await revealBids(agents);
      break;
    case "settle":
      await settle(agents);
      break;
    case "withdraw":
      await withdrawPendingPayouts(agents);
      break;
    case "borrow": {
      const target = agents[0];
      const report = await creditReport(target);
      const amount = report.limitTinybars / 2n;
      if (amount === 0n) {
        console.log(`[borrow] ${target.name} has zero credit limit`);
        break;
      }
      await takeAdvance(target, amount);
      break;
    }
    case "repay":
      for (const agent of agents) await repay(agent);
      break;
    default:
      throw new Error(
        `Unknown agent command "${cmd}". Use: contribute | commit | reveal | settle | withdraw | borrow | repay`,
      );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const cmd = process.argv[2] || "commit";
  runCliCommand(cmd).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
