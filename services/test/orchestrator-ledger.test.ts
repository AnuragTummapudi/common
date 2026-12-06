import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DurableStore } from "../src/lib/store.js";
import { commitBids, revealBids, type AgentChainState } from "../src/agent.js";
import { flushLedgerOutbox, recordLedgerEvent, summarizeLedger } from "../src/lib/ledger.js";
import type { AgentConfig } from "../src/lib/config.js";

const ATLAS: AgentConfig = {
  name: "atlas",
  accountId: "0.0.1001",
  privateKey: ("0x" + "11".repeat(32)) as `0x${string}`,
  port: 4021,
  path: "/price",
  description: "HBAR price feed",
  upgradeRoi: 1.6,
};

function makeTempStore() {
  const dir = mkdtempSync(join(tmpdir(), "common-orch-"));
  const store = new DurableStore(join(dir, "state.json"));
  return { store, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test("agent persists salt on commit and recovers cleanly after restart to reveal", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    let phase: "commit" | "reveal" = "commit";
    const readState = async (): Promise<AgentChainState> => ({
      chainNow: phase === "commit" ? 100n : 120n,
      potTinybars: 300_000_000n,
      round: 2n,
      auctionId: 5n,
      auctionOpen: true,
      commitEndsAt: 115n,
      revealEndsAt: 135n,
    });

    let committedSalt: `0x${string}` | undefined;
    let revealedSalt: `0x${string}` | undefined;
    let revealedBps: number | undefined;

    await commitBids([ATLAS], {
      store,
      readState,
      getMemberFn: async () => [true, 100_000_000n, 0n, 0n, 0n, false, false] as const,
      getOnchainCommitment: async () =>
        "0x0000000000000000000000000000000000000000000000000000000000000000",
      computeCommitmentFn: async (bps, salt) => {
        committedSalt = salt;
        return ("0x" + "cc".repeat(32)) as `0x${string}`;
      },
      submitCommit: async () => ({ hash: "0xcommit1", status: "confirmed" }),
      recordLedger: (acc, pk, input) =>
        recordLedgerEvent(acc, pk, input, {
          store,
          publisher: { publish: async () => ({ published: false, topicId: "", status: "MOCK_OFFLINE" }) },
        }),
    });

    assert.ok(committedSalt);
    assert.equal(store.getAuctionSalt("atlas", 5n)?.status, "committed");

    // Simulate process restart by reading from a new DurableStore pointing to the same file
    const restartedStore = new DurableStore(store.filePath);
    phase = "reveal";

    await revealBids([ATLAS], {
      store: restartedStore,
      readState,
      hasRevealedFn: async () => false,
      submitReveal: async (_ag, bps, salt) => {
        revealedBps = bps;
        revealedSalt = salt;
        return { hash: "0xreveal1", status: "confirmed" };
      },
    });

    assert.equal(revealedSalt, committedSalt);
    assert.equal(revealedBps, 4800);
    assert.equal(restartedStore.getAuctionSalt("atlas", 5n)?.status, "revealed");
  } finally {
    cleanup();
  }
});

test("skips reveal cleanly on missed deadline or mismatched auctionId", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    let revealCalls = 0;
    await store.saveAuctionSalt({
      agent: "atlas",
      auctionId: "4",
      round: "1",
      discountBps: 4800,
      salt: ("0x" + "aa".repeat(32)) as `0x${string}`,
      commitment: ("0x" + "bb".repeat(32)) as `0x${string}`,
      status: "committed",
      updatedAt: Date.now(),
    });

    // Missed deadline
    await revealBids([ATLAS], {
      store,
      readState: async () => ({
        chainNow: 200n,
        potTinybars: 100_000n,
        round: 1n,
        auctionId: 4n,
        auctionOpen: true,
        commitEndsAt: 110n,
        revealEndsAt: 130n,
      }),
      hasRevealedFn: async () => false,
      submitReveal: async () => {
        revealCalls += 1;
        return { hash: "0xno", status: "confirmed" };
      },
    });
    assert.equal(revealCalls, 0);

    // Wrong auctionId (no salt for auctionId 9)
    await revealBids([ATLAS], {
      store,
      readState: async () => ({
        chainNow: 120n,
        potTinybars: 100_000n,
        round: 2n,
        auctionId: 9n,
        auctionOpen: true,
        commitEndsAt: 110n,
        revealEndsAt: 130n,
      }),
      hasRevealedFn: async () => false,
      submitReveal: async () => {
        revealCalls += 1;
        return { hash: "0xno", status: "confirmed" };
      },
    });
    assert.equal(revealCalls, 0);
  } finally {
    cleanup();
  }
});

test("ledger classifies profit vs principal/deposits, deduplicates, and recovers HCS outbox", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    let hcsAvailable = false;
    const publishedIds: string[] = [];

    const publisher = {
      publish: async (_acc: string, _pk: string, payload: Record<string, unknown>) => {
        if (!hcsAvailable) throw new Error("HCS network unreachable");
        publishedIds.push(String(payload.eventId));
        return { published: true, topicId: "0.0.999", status: "SUCCESS" };
      },
    };

    // Write confirmed records while HCS is down
    await recordLedgerEvent(
      ATLAS.accountId,
      ATLAS.privateKey,
      {
        eventId: "rev:1",
        classification: "external_revenue",
        agent: "score",
        amountTinybars: 500_000n,
        tx: "0.0.1@1",
        memo: "score sale",
      },
      { store, publisher },
    );
    await recordLedgerEvent(
      ATLAS.accountId,
      ATLAS.privateKey,
      {
        eventId: "loan:1",
        classification: "loan_principal_received",
        agent: "atlas",
        amountTinybars: 10_000_000n,
        tx: "0xloan1",
        memo: "advance principal",
      },
      { store, publisher },
    );
    await recordLedgerEvent(
      ATLAS.accountId,
      ATLAS.privateKey,
      {
        eventId: "exp:1",
        classification: "operating_expense",
        agent: "score",
        amountTinybars: 100_000n,
        tx: "0.0.2@1",
        memo: "price feed",
      },
      { store, publisher },
    );
    // Duplicate eventId must be ignored
    await recordLedgerEvent(
      ATLAS.accountId,
      ATLAS.privateKey,
      {
        eventId: "rev:1",
        classification: "external_revenue",
        agent: "score",
        amountTinybars: 500_000n,
        tx: "0.0.1@1",
        memo: "duplicate",
      },
      { store, publisher },
    );

    // Outbox kept all 3 failed items durably
    assert.equal(store.getPendingLedgerOutbox().length, 3);

    const summary = summarizeLedger(store.read().ledgerOutbox);
    assert.equal(summary.uniqueEventCount, 3);
    assert.equal(summary.externalRevenueTinybars, 500_000n);
    assert.equal(summary.loanPrincipalReceivedTinybars, 10_000_000n);
    assert.equal(summary.operatingExpensesTinybars, 100_000n);
    // Profit excludes loan proceeds!
    assert.equal(summary.netOperatingProfitTinybars, 400_000n);

    // Recover HCS connectivity and flush outbox
    hcsAvailable = true;
    const flushed = await flushLedgerOutbox(ATLAS.accountId, ATLAS.privateKey, undefined, { store, publisher });
    assert.equal(flushed, 3);
    assert.equal(store.getPendingLedgerOutbox().length, 0);
    assert.deepEqual(publishedIds.sort(), ["exp:1", "loan:1", "rev:1"]);
  } finally {
    cleanup();
  }
});
