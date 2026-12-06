import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DurableStore } from "../src/lib/store.js";
import { contributeRevenue } from "../src/agent.js";
import type { AgentConfig } from "../src/lib/config.js";
import { recordLedgerEvent } from "../src/lib/ledger.js";

const TEST_AGENT: AgentConfig = {
  name: "atlas",
  accountId: "0.0.1001",
  privateKey: ("0x" + "11".repeat(32)) as `0x${string}`,
  port: 4021,
  path: "/price",
  description: "HBAR price feed",
  upgradeRoi: 1.6,
};

function makeTempStore() {
  const dir = mkdtempSync(join(tmpdir(), "common-rev-"));
  const store = new DurableStore(join(dir, "state.json"));
  return { store, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test("deduplicates settlement records and distinguishes internal vs external revenue", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    const ext = await store.recordConfirmedPayment({
      paymentId: "hedera:testnet:0.0.500@1700000000.1",
      service: "atlas",
      network: "hedera:testnet",
      asset: "0.0.0",
      amountTinybars: "200000",
      payer: "0.0.9999",
      payTo: "0.0.1001",
      transaction: "0.0.500@1700000000.1",
      classification: "external_revenue",
      status: "settled",
      settledAt: Date.now(),
    });
    assert.equal(ext.recorded, true);

    // Replay of same paymentId must NOT double count
    const dup = await store.recordConfirmedPayment({
      paymentId: "hedera:testnet:0.0.500@1700000000.1",
      service: "atlas",
      network: "hedera:testnet",
      asset: "0.0.0",
      amountTinybars: "200000",
      payer: "0.0.9999",
      payTo: "0.0.1001",
      transaction: "0.0.500@1700000000.1",
      classification: "external_revenue",
      status: "settled",
      settledAt: Date.now(),
    });
    assert.equal(dup.recorded, false);

    await store.recordConfirmedPayment({
      paymentId: "hedera:testnet:0.0.100@1700000001.1",
      service: "atlas",
      network: "hedera:testnet",
      asset: "0.0.0",
      amountTinybars: "100000",
      payer: "0.0.100",
      payTo: "0.0.1001",
      transaction: "0.0.100@1700000001.1",
      classification: "internal_revenue",
      status: "settled",
      settledAt: Date.now(),
    });

    const rev = store.getAgentRevenue("atlas");
    assert.equal(rev.externalTinybars, 200_000n);
    assert.equal(rev.internalTinybars, 100_000n);
    assert.equal(rev.totalTinybars, 300_000n);
  } finally {
    cleanup();
  }
});

test("contributes remaining obligation cumulatively and recovers cleanly after restart", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    await store.recordConfirmedPayment({
      paymentId: "hedera:testnet:tx1",
      service: "atlas",
      network: "hedera:testnet",
      asset: "0.0.0",
      amountTinybars: "300000",
      payer: "0.0.9999",
      payTo: "0.0.1001",
      transaction: "tx1",
      classification: "external_revenue",
      status: "settled",
      settledAt: Date.now(),
    });
    // Suppose 20,000 tinybars already confirmed previously
    await store.addConfirmedContribution("atlas", 20_000n);

    const submittedAmounts: bigint[] = [];
    const contributed = await contributeRevenue(TEST_AGENT, {
      store,
      getBalanceTinybars: async () => 10_000_000n,
      submitContribution: async (_ag, amt) => {
        submittedAmounts.push(amt);
        return { hash: "0xabc", status: "confirmed" };
      },
      recordLedger: (acc, pk, input) =>
        recordLedgerEvent(acc, pk, input, {
          store,
          publisher: { publish: async () => ({ published: false, topicId: "", status: "MOCK_OFFLINE" }) },
        }),
    });

    assert.equal(contributed, 10_000n);
    assert.deepEqual(submittedAmounts, [10_000n]);
    assert.equal(store.getConfirmedContribution("atlas"), 30_000n);

    // Re-running after restart must NOT re-contribute 30,000 tinybars!
    const rerun = await contributeRevenue(TEST_AGENT, {
      store,
      getBalanceTinybars: async () => 10_000_000n,
      submitContribution: async (_ag, amt) => {
        submittedAmounts.push(amt);
        return { hash: "0xdef", status: "confirmed" };
      },
    });
    assert.equal(rerun, 0n);
    assert.deepEqual(submittedAmounts, [10_000n]);
  } finally {
    cleanup();
  }
});

test("refuses to mark contribution paid when tx outcome is pending/reverted", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    await store.recordConfirmedPayment({
      paymentId: "hedera:testnet:tx-fail",
      service: "atlas",
      network: "hedera:testnet",
      asset: "0.0.0",
      amountTinybars: "100000",
      payer: "0.0.9999",
      payTo: "0.0.1001",
      transaction: "tx-fail",
      classification: "external_revenue",
      status: "settled",
      settledAt: Date.now(),
    });

    await assert.rejects(
      () =>
        contributeRevenue(TEST_AGENT, {
          store,
          getBalanceTinybars: async () => 10_000_000n,
          submitContribution: async () => ({ hash: "0xpending", status: "pending" }),
        }),
      /uncertain/,
    );
    assert.equal(store.getConfirmedContribution("atlas"), 0n);
  } finally {
    cleanup();
  }
});
