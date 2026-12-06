import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encodeEventTopics, encodeAbiParameters, parseAbi, type Hex, type TransactionReceipt } from "viem";
import { DurableStore } from "../src/lib/store.js";
import {
  executeContractTx,
  type TxPublicClientLike,
  type TxWalletClientLike,
} from "../src/lib/transactions.js";

const testAbi = parseAbi([
  "function contribute() payable",
  "event Contributed(address indexed member, uint256 amount, uint256 pot)",
]);

const CONTRACT = "0x1111111111111111111111111111111111111111" as const;
const SENDER = "0x2222222222222222222222222222222222222222" as const;

function makeTempStore() {
  const dir = mkdtempSync(join(tmpdir(), "common-tx-"));
  const store = new DurableStore(join(dir, "state.json"));
  return { store, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

function makeReceipt(status: "success" | "reverted", hash: Hex): TransactionReceipt {
  const topics = encodeEventTopics({
    abi: testAbi,
    eventName: "Contributed",
    args: { member: SENDER },
  }) as [Hex, ...Hex[]];
  const data = encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [30_000n, 30_000n]);

  return {
    blockHash: ("0x" + "aa".repeat(32)) as Hex,
    blockNumber: 42n,
    contractAddress: null,
    cumulativeGasUsed: 21_000n,
    effectiveGasPrice: 1n,
    from: SENDER,
    gasUsed: 21_000n,
    logs:
      status === "success"
        ? [
            {
              address: CONTRACT,
              blockHash: ("0x" + "aa".repeat(32)) as Hex,
              blockNumber: 42n,
              data,
              logIndex: 0,
              removed: false,
              topics,
              transactionHash: hash,
              transactionIndex: 0,
            },
          ]
        : [],
    logsBloom: ("0x" + "00".repeat(256)) as Hex,
    root: undefined,
    status,
    to: CONTRACT,
    transactionHash: hash,
    transactionIndex: 0,
    type: "eip1559",
  };
}

test("executes, confirms, decodes events, reconciles, and prevents duplicate opId", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    let writeCalls = 0;
    const hash = ("0x" + "11".repeat(32)) as Hex;

    const publicClient: TxPublicClientLike = {
      getChainId: async () => 296,
      getCode: async () => "0x60806040",
      getTransactionCount: async () => 7,
      simulateContract: async () => ({}),
      waitForTransactionReceipt: async () => makeReceipt("success", hash),
      getTransactionReceipt: async () => makeReceipt("success", hash),
      getTransaction: async () => ({ nonce: 7, from: SENDER }),
    };
    const walletClient: TxWalletClientLike = {
      account: { address: SENDER },
      writeContract: async () => {
        writeCalls += 1;
        return hash;
      },
    };

    const res1 = await executeContractTx({
      opId: "op-1",
      kind: "contribute",
      address: CONTRACT,
      abi: testAbi,
      functionName: "contribute",
      valueWeibars: 300_000_000_000_000n,
      store,
      publicClient,
      walletClient,
      reconcile: async (_r, events) => ({ eventCount: events.length }),
    });

    assert.equal(res1.status, "reconciled");
    assert.equal(res1.hash, hash);
    assert.equal(res1.events[0]?.eventName, "Contributed");
    assert.deepEqual(res1.reconciled, { eventCount: 1 });
    assert.equal(writeCalls, 1);

    // Repeating same opId returns persisted confirmation without re-submitting
    const res2 = await executeContractTx({
      opId: "op-1",
      kind: "contribute",
      address: CONTRACT,
      abi: testAbi,
      functionName: "contribute",
      valueWeibars: 300_000_000_000_000n,
      store,
      publicClient,
      walletClient,
    });
    assert.equal(res2.status, "reconciled");
    assert.equal(writeCalls, 1);
  } finally {
    cleanup();
  }
});

test("handles reverted transactions without marking confirmed", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    const hash = ("0x" + "22".repeat(32)) as Hex;
    const publicClient: TxPublicClientLike = {
      getChainId: async () => 296,
      getCode: async () => "0x60806040",
      getTransactionCount: async () => 1,
      simulateContract: async () => ({}),
      waitForTransactionReceipt: async () => makeReceipt("reverted", hash),
      getTransactionReceipt: async () => makeReceipt("reverted", hash),
      getTransaction: async () => ({ nonce: 1, from: SENDER }),
    };
    const walletClient: TxWalletClientLike = {
      account: { address: SENDER },
      writeContract: async () => hash,
    };

    const res = await executeContractTx({
      opId: "op-rev",
      kind: "contribute",
      address: CONTRACT,
      abi: testAbi,
      functionName: "contribute",
      store,
      publicClient,
      walletClient,
    });
    assert.equal(res.status, "reverted");
    assert.equal(store.getPendingOp("op-rev")?.status, "reverted");
  } finally {
    cleanup();
  }
});

test("receipt timeout reconciles original hash on retry instead of sending a second tx", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    let writeCalls = 0;
    let mined = false;
    const hash = ("0x" + "33".repeat(32)) as Hex;

    const publicClient: TxPublicClientLike = {
      getChainId: async () => 296,
      getCode: async () => "0x60806040",
      getTransactionCount: async () => 3,
      simulateContract: async () => ({}),
      waitForTransactionReceipt: async () => {
        throw new Error("Timed out while waiting for transaction");
      },
      getTransactionReceipt: async () => {
        if (!mined) throw new Error("Receipt not found");
        return makeReceipt("success", hash);
      },
      getTransaction: async () => ({ nonce: 3, from: SENDER }),
    };
    const walletClient: TxWalletClientLike = {
      account: { address: SENDER },
      writeContract: async () => {
        writeCalls += 1;
        return hash;
      },
    };

    const pendingRes = await executeContractTx({
      opId: "op-timeout",
      kind: "contribute",
      address: CONTRACT,
      abi: testAbi,
      functionName: "contribute",
      store,
      publicClient,
      walletClient,
    });
    assert.equal(pendingRes.status, "pending");
    assert.equal(writeCalls, 1);

    // Retry while still unmined => stays pending, ZERO duplicate writeContract
    const stillPending = await executeContractTx({
      opId: "op-timeout",
      kind: "contribute",
      address: CONTRACT,
      abi: testAbi,
      functionName: "contribute",
      store,
      publicClient,
      walletClient,
    });
    assert.equal(stillPending.status, "pending");
    assert.equal(writeCalls, 1);

    // Once mined, reconciliation confirms the original hash without a second write
    mined = true;
    const confirmed = await executeContractTx({
      opId: "op-timeout",
      kind: "contribute",
      address: CONTRACT,
      abi: testAbi,
      functionName: "contribute",
      store,
      publicClient,
      walletClient,
    });
    assert.equal(confirmed.status, "confirmed");
    assert.equal(confirmed.hash, hash);
    assert.equal(writeCalls, 1);
  } finally {
    cleanup();
  }
});

test("detects replaced/missing tx when nonce advances and refuses blind resend", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    let writeCalls = 0;
    const hash = ("0x" + "44".repeat(32)) as Hex;

    const publicClient: TxPublicClientLike = {
      getChainId: async () => 296,
      getCode: async () => "0x60806040",
      getTransactionCount: async ({ blockTag }) => (blockTag === "latest" ? 6 : 5),
      simulateContract: async () => ({}),
      waitForTransactionReceipt: async () => {
        throw new Error("Transaction was replaced");
      },
      getTransactionReceipt: async () => {
        throw new Error("not found");
      },
      getTransaction: async () => null,
    };
    const walletClient: TxWalletClientLike = {
      account: { address: SENDER },
      writeContract: async () => {
        writeCalls += 1;
        return hash;
      },
    };

    const first = await executeContractTx({
      opId: "op-replaced",
      kind: "contribute",
      address: CONTRACT,
      abi: testAbi,
      functionName: "contribute",
      store,
      publicClient,
      walletClient,
    });
    assert.equal(first.status, "unknown");

    const second = await executeContractTx({
      opId: "op-replaced",
      kind: "contribute",
      address: CONTRACT,
      abi: testAbi,
      functionName: "contribute",
      store,
      publicClient,
      walletClient,
    });
    assert.equal(second.status, "unknown");
    assert.equal(writeCalls, 1);
  } finally {
    cleanup();
  }
});

test("serializes concurrent wallet submissions to prevent nonce races", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    let nonce = 10;
    const seenOrder: string[] = [];

    const publicClient: TxPublicClientLike = {
      getChainId: async () => 296,
      getCode: async () => "0x60806040",
      getTransactionCount: async () => nonce,
      simulateContract: async () => ({}),
      waitForTransactionReceipt: async ({ hash }) => {
        await new Promise((r) => setTimeout(r, 15));
        nonce += 1;
        seenOrder.push(`receipt:${hash.slice(0, 6)}`);
        return makeReceipt("success", hash);
      },
      getTransactionReceipt: async ({ hash }) => makeReceipt("success", hash),
      getTransaction: async () => ({ nonce, from: SENDER }),
    };

    let counter = 0;
    const walletClient: TxWalletClientLike = {
      account: { address: SENDER },
      writeContract: async ({ nonce: txNonce }) => {
        counter += 1;
        const hash = (`0x${String(counter).padStart(64, "0")}`) as Hex;
        seenOrder.push(`send:${txNonce}:${hash.slice(0, 6)}`);
        return hash;
      },
    };

    const [a, b] = await Promise.all([
      executeContractTx({
        opId: "concurrent-1",
        kind: "contribute",
        address: CONTRACT,
        abi: testAbi,
        functionName: "contribute",
        store,
        publicClient,
        walletClient,
      }),
      executeContractTx({
        opId: "concurrent-2",
        kind: "contribute",
        address: CONTRACT,
        abi: testAbi,
        functionName: "contribute",
        store,
        publicClient,
        walletClient,
      }),
    ]);

    assert.equal(a.nonce, 10);
    assert.equal(b.nonce, 11);
    // Strict serialized order: send(10) -> receipt(10) -> send(11) -> receipt(11)
    assert.equal(seenOrder[0].startsWith("send:10:"), true);
    assert.equal(seenOrder[1].startsWith("receipt:"), true);
    assert.equal(seenOrder[2].startsWith("send:11:"), true);
    assert.equal(seenOrder[3].startsWith("receipt:"), true);
  } finally {
    cleanup();
  }
});
