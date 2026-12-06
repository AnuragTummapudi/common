import { privateKeyToAccount } from "viem/accounts";
import { startAtlas } from "./atlas.js";
import { startEcho } from "./echo.js";
import { startNova } from "./nova.js";
import { startScoreServer } from "./score.js";
import { config, loadAgents, loadExternalBuyer, loadOwner, loadScoreAgent } from "./lib/config.js";
import { buyFrom } from "./buyer.js";
import { buyScore, scoreAgentAsBuyer } from "./score-buyer.js";
import { recordLedgerEvent } from "./lib/ledger.js";
import {
  commitBids,
  contributeRevenue,
  readAgentSnapshot,
  repay,
  revealBids,
  settle,
  takeAdvance,
} from "./agent.js";
import {
  advanceOf,
  assertTxSucceeded,
  contribute,
  join,
  maxAdvance,
  openAuction,
  readMembers,
  readPool,
  setTiming,
} from "./lib/pool.js";
import { hashscanTx } from "./lib/hedera.js";
import { parseHbarToTinybars } from "./lib/units.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitUntilChainTime(targetEpochSec: bigint, label: string): Promise<void> {
  for (;;) {
    const state = await readAgentSnapshot();
    if (state.chainNow >= targetEpochSec) return;
    const rem = Number(targetEpochSec - state.chainNow);
    console.log(`[wait] ${label}: chain=${state.chainNow} target=${targetEpochSec} (~${rem}s remaining)`);
    await sleep(Math.min(5000, Math.max(1500, rem * 1000)));
  }
}

async function main() {
  await Promise.all([startAtlas(), startEcho(), startNova(), startScoreServer()]);

  const agents = loadAgents();
  const owner = loadOwner();

  console.log("configuring demo timing (20s auction, 0.0001 HBAR minPot)...");
  assertTxSucceeded(
    await setTiming(owner.privateKey, 120, 20, parseHbarToTinybars("0.0001"), `demo:setTiming:${Date.now()}`),
  );

  console.log("joining agents (0.01 HBAR stake = 1,000,000 tinybars)...");
  for (const agent of agents) {
    try {
      const res = assertTxSucceeded(
        await join(agent.privateKey, parseHbarToTinybars("0.01"), `demo:join:${agent.name}`, agent.name),
      );
      console.log(`[join] ${agent.name} tx=${hashscanTx(res.hash)}`);
    } catch {
      console.log(`[join] ${agent.name} already a member`);
    }
  }

  console.log("buyer purchasing from each agent over x402...");
  for (let i = 0; i < 3; i++) {
    for (const agent of agents) {
      const purchase = await buyFrom(agent);
      console.log(`[buy] ${purchase.agent} tx=${purchase.transaction ?? "n/a"}`);
    }
  }

  console.log("contributing 10% of confirmed x402 revenue (tinybar-denominated)...");
  for (const agent of agents) {
    await contributeRevenue(agent);
  }

  const before = await readPool();
  console.log(`[pool] pot=${before.potTinybars} tinybars round=${before.round}`);

  if (!before.auctionOpen) {
    const res = assertTxSucceeded(
      await openAuction(owner.privateKey, `demo:openAuction:${before.round}:${Date.now()}`),
    );
    console.log(`[auction] opened tx=${hashscanTx(res.hash)}`);
  }

  await commitBids(agents);

  const afterCommit = await readAgentSnapshot();
  await waitUntilChainTime(afterCommit.commitEndsAt, "commit window");

  await revealBids(agents);

  const afterReveal = await readAgentSnapshot();
  await waitUntilChainTime(afterReveal.revealEndsAt, "reveal window");

  await settle(agents);

  console.log("rebuilding the pot for the advance market (0.002 HBAR each)...");
  for (const agent of agents) {
    const res = assertTxSucceeded(
      await contribute(agent.privateKey, parseHbarToTinybars("0.002"), `demo:fund:${agent.name}:${Date.now()}`, agent.name),
    );
    console.log(`[fund] ${agent.name} tx=${hashscanTx(res.hash)}`);
  }

  console.log("atlas requests an advance against its history...");
  const atlas = agents[0];
  const atlasAddress = privateKeyToAccount(atlas.privateKey).address;
  const limitTinybars = await maxAdvance(atlasAddress);
  const amountTinybars = limitTinybars / 2n;
  if (amountTinybars > 0n) {
    await takeAdvance(atlas, amountTinybars);
    const adv = await advanceOf(atlasAddress);
    const owedTinybars = adv[0] + adv[1] - adv[2];
    await repay(atlas, owedTinybars);
  } else {
    console.log("[advance] limit is zero, skipping");
  }

  console.log("score agent buys its own operating input (cost)...");
  const scoreAgent = loadScoreAgent();
  const cost = await buyFrom(agents[0], scoreAgentAsBuyer());
  if (cost.transaction) {
    await recordLedgerEvent(scoreAgent.accountId, scoreAgent.privateKey, {
      eventId: `expense:score:${cost.transaction}`,
      classification: "operating_expense",
      agent: "score",
      amountTinybars: BigInt(config.priceTinybar),
      tx: cost.transaction,
      counterparty: agents[0].accountId,
      memo: "price feed input",
    });
  }
  console.log(`[cost] score agent paid for a price feed tx=${cost.transaction ?? "n/a"}`);

  console.log("external counterparty buys a score...");
  const external = loadExternalBuyer();
  const sale = await buyScore(external, atlasAddress);
  console.log(
    `[score] score=${sale.report.score} verified=${sale.verified} explicitExternal=${external.isExplicitExternal} tx=${sale.transaction ?? "n/a"}`,
  );

  const after = await readPool();
  const members = await readMembers();
  console.log("\n=== final state (tinybars) ===");
  console.log(`round: ${after.round}`);
  console.log(`pot:   ${after.potTinybars}`);
  console.log(`winner:${after.winner}`);
  console.log(`payout:${after.payoutTinybars}`);
  for (const m of members) {
    console.log(`member ${m.wallet} contributed=${m.contributed} received=${m.received} won=${m.hasWon}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
