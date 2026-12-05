import { parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import "./atlas.js";
import "./echo.js";
import "./nova.js";
import "./score.js";
import { config, loadAgents, loadExternalBuyer, loadOwner, loadScoreAgent } from "./lib/config.js";
import { buyFrom } from "./buyer.js";
import { buyScore, scoreAgentAsBuyer } from "./score-buyer.js";
import { recordLedger } from "./lib/ledger.js";
import { contributeRevenue, commitBids, repay, revealBids, settle, takeAdvance } from "./agent.js";
import { advanceOf, contribute, join, maxAdvance, openAuction, readMembers, readPool, setTiming } from "./lib/pool.js";
import { hashscanTx } from "./lib/hedera.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const agents = loadAgents();
  const owner = loadOwner();

  console.log("waiting for services...");
  await sleep(1500);

  console.log("configuring demo timing (8s auction)...");
  await setTiming(owner.privateKey, 60, 8, parseEther("0.0001"));

  console.log("joining agents...");
  for (const agent of agents) {
    try {
      const hash = await join(agent.privateKey, parseEther("0.01"));
      console.log(`[join] ${agent.name} tx=${hashscanTx(hash)}`);
    } catch (err) {
      console.log(`[join] ${agent.name} already a member`);
    }
  }

  console.log("buyer purchasing from each agent...");
  for (let i = 0; i < 3; i++) {
    for (const agent of agents) {
      const purchase = await buyFrom(agent);
      console.log(`[buy] ${purchase.agent} tx=${purchase.transaction ?? "n/a"}`);
    }
  }

  console.log("contributing 10% of revenue...");
  for (const agent of agents) await contributeRevenue(agent);

  const before = await readPool();
  console.log(`[pool] pot=${before.pot} round=${before.round}`);

  if (!before.auctionOpen) {
    const hash = await openAuction(owner.privateKey);
    console.log(`[auction] opened tx=${hashscanTx(hash)}`);
  }

  await commitBids(agents);

  console.log("waiting for the commit window...");
  await sleep(5000);

  await revealBids(agents);

  console.log("waiting for the reveal window...");
  await sleep(5000);

  await settle(agents);

  console.log("rebuilding the pot for the advance market...");
  for (const agent of agents) {
    const hash = await contribute(agent.privateKey, parseEther("0.002"));
    console.log(`[fund] ${agent.name} tx=${hashscanTx(hash)}`);
  }

  console.log("atlas requests an advance against its history...");
  const atlas = agents[0];
  const atlasAddress = privateKeyToAccount(atlas.privateKey).address;
  const limit = await maxAdvance(atlasAddress);
  const amount = limit / 2n;
  if (amount > 0n) {
    await takeAdvance(atlas, amount);
    const adv = await advanceOf(atlasAddress);
    const total = adv[0] + adv[1];
    await repay(atlas, total);
  } else {
    console.log("[advance] limit is zero, skipping");
  }

  console.log("score agent buys its own input (cost)...");
  const scoreAgent = loadScoreAgent();
  const cost = await buyFrom(agents[0], scoreAgentAsBuyer());
  await recordLedger(scoreAgent.accountId, scoreAgent.privateKey, {
    kind: "cost",
    agent: "score",
    amountTinybar: BigInt(config.priceTinybar),
    memo: "price feed",
    tx: cost.transaction,
  });
  console.log(`[cost] score agent paid for a price feed tx=${cost.transaction ?? "n/a"}`);

  console.log("external counterparty buys a score (revenue)...");
  const external = loadExternalBuyer();
  const sale = await buyScore(external, atlasAddress);
  await recordLedger(scoreAgent.accountId, scoreAgent.privateKey, {
    kind: "revenue",
    agent: "score",
    amountTinybar: BigInt(config.priceTinybar),
    memo: `score:${atlasAddress}`,
    tx: sale.transaction,
  });
  console.log(
    `[revenue] score=${sale.report.score} verified=${sale.verified} tx=${sale.transaction ?? "n/a"}`,
  );

  const after = await readPool();
  const members = await readMembers();
  console.log("\n=== final state ===");
  console.log(`round: ${after.round}`);
  console.log(`pot:   ${after.pot}`);
  console.log(`winner:${after.winner}`);
  console.log(`payout:${after.payout}`);
  for (const m of members) {
    console.log(`member ${m.wallet} contributed=${m.contributed} received=${m.received} won=${m.hasWon}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
