import {
  type Abi,
  type Address,
  type Hex,
  type Log,
  type TransactionReceipt,
  encodeFunctionData,
  keccak256,
  parseEventLogs,
} from "viem";
import { hederaTestnet, publicClient as defaultPublicClient, walletFor } from "./hedera.js";
import { DurableStore, defaultStore, type TxLifecycleStatus } from "./store.js";

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
}

/** Bounded exponential backoff for safe read operations only. Never retries writes blindly. */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const attempts = opts.attempts ?? 3;
  const baseDelayMs = opts.baseDelayMs ?? 250;
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * 2 ** i));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

const walletLocks = new Map<string, Promise<unknown>>();

/** Serialize concurrent blockchain submissions from the same wallet address to prevent nonce races. */
export async function withWalletLock<T>(sender: string, fn: () => Promise<T>): Promise<T> {
  const key = sender.toLowerCase();
  const prev = walletLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((r) => {
    release = r;
  });
  const chained = prev.then(() => current);
  walletLocks.set(key, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (walletLocks.get(key) === chained) {
      walletLocks.delete(key);
    }
  }
}

export interface TxPublicClientLike {
  getChainId: () => Promise<number>;
  getCode: (args: { address: Address }) => Promise<Hex | undefined>;
  getTransactionCount: (args: { address: Address; blockTag?: "latest" | "pending" }) => Promise<number>;
  simulateContract: (args: {
    address: Address;
    abi: Abi;
    functionName: string;
    args?: readonly unknown[];
    value?: bigint;
    account: Address;
  }) => Promise<unknown>;
  waitForTransactionReceipt: (args: { hash: Hex; timeout?: number }) => Promise<TransactionReceipt>;
  getTransactionReceipt: (args: { hash: Hex }) => Promise<TransactionReceipt>;
  getTransaction: (args: { hash: Hex }) => Promise<{ nonce: number; from: Address } | null>;
  sendRawTransaction?: (args: { serializedTransaction: Hex }) => Promise<Hex>;
}

export interface TxWalletClientLike {
  account: { address: Address };
  prepareTransactionRequest?: (args: any) => Promise<any>;
  signTransaction?: (args: any) => Promise<Hex>;
  writeContract: (args: {
    address: Address;
    abi: Abi;
    functionName: string;
    args?: readonly unknown[];
    value?: bigint;
    nonce?: number;
    account: unknown;
  }) => Promise<Hex>;
  deployContract?: (args: {
    abi: Abi;
    bytecode: Hex;
    args?: readonly unknown[];
    value?: bigint;
    account: unknown;
  }) => Promise<Hex>;
}

export interface ExecuteContractTxParams<TReconciled = unknown> {
  opId: string;
  kind: string;
  agent?: string;
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
  valueWeibars?: bigint;
  privateKey?: `0x${string}`;
  expectedChainId?: number;
  simulate?: boolean;
  receiptTimeoutMs?: number;
  store?: DurableStore;
  publicClient?: TxPublicClientLike;
  walletClient?: TxWalletClientLike;
  reconcile?: (receipt: TransactionReceipt, events: ReturnType<typeof parseEventLogs>) => Promise<TReconciled> | TReconciled;
}

export interface TxExecutionResult<TReconciled = unknown> {
  opId: string;
  status: TxLifecycleStatus;
  hash?: Hex;
  blockNumber?: bigint;
  nonce?: number;
  events: Array<{ eventName?: string; args?: unknown }>;
  reconciled?: TReconciled;
  error?: string;
}

function isReceiptTimeout(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return msg.includes("timed out") || msg.includes("timeout") || msg.includes("not found");
}

function isReplacedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return msg.includes("replaced") || msg.includes("repriced") || msg.includes("cancelled");
}

async function reconcileExistingHash<TReconciled>(
  params: ExecuteContractTxParams<TReconciled>,
  publicClient: TxPublicClientLike,
  store: DurableStore,
  existingHash: Hex,
  sender: Address,
  existingNonce: number | undefined,
): Promise<TxExecutionResult<TReconciled>> {
  const now = Date.now();
  try {
    const receipt = await publicClient.getTransactionReceipt({ hash: existingHash });
    if (receipt.status !== "success") {
      await store.upsertPendingOp({
        opId: params.opId,
        agent: params.agent,
        kind: params.kind,
        chainId: params.expectedChainId ?? hederaTestnet.id,
        contract: params.address,
        sender,
        functionName: params.functionName,
        valueWeibars: (params.valueWeibars ?? 0n).toString(),
        nonce: existingNonce,
        hash: existingHash,
        status: "reverted",
        blockNumber: receipt.blockNumber.toString(),
        error: "Transaction reverted on-chain",
        createdAt: now,
        updatedAt: now,
      });
      return { opId: params.opId, status: "reverted", hash: existingHash, blockNumber: receipt.blockNumber, nonce: existingNonce, events: [], error: "Transaction reverted on-chain" };
    }

    const decoded = parseEventLogs({ abi: params.abi, logs: receipt.logs as Log[] });
    const reconciled = params.reconcile ? await params.reconcile(receipt, decoded) : undefined;
    const finalStatus: TxLifecycleStatus = params.reconcile ? "reconciled" : "confirmed";
    await store.upsertPendingOp({
      opId: params.opId,
      agent: params.agent,
      kind: params.kind,
      chainId: params.expectedChainId ?? hederaTestnet.id,
      contract: params.address,
      sender,
      functionName: params.functionName,
      valueWeibars: (params.valueWeibars ?? 0n).toString(),
      nonce: existingNonce,
      hash: existingHash,
      status: finalStatus,
      blockNumber: receipt.blockNumber.toString(),
      createdAt: now,
      updatedAt: now,
    });
    return {
      opId: params.opId,
      status: finalStatus,
      hash: existingHash,
      blockNumber: receipt.blockNumber,
      nonce: existingNonce,
      events: decoded.map((d) => ({ eventName: d.eventName, args: d.args })),
      reconciled,
    };
  } catch {
    // Still not mined or replaced: inspect nonce & transaction pool without submitting a duplicate!
    let status: TxLifecycleStatus = "pending";
    let error = "Original transaction still pending or unconfirmed; refusing duplicate submission";
    try {
      const tx = await publicClient.getTransaction({ hash: existingHash });
      if (!tx && existingNonce !== undefined) {
        const latestNonce = await publicClient.getTransactionCount({ address: sender, blockTag: "latest" });
        if (latestNonce > existingNonce) {
          status = "unknown";
          error = `Original tx ${existingHash} missing while nonce ${existingNonce} was consumed (likely replaced/cancelled)`;
        }
      }
    } catch {
      status = "unknown";
    }
    await store.upsertPendingOp({
      opId: params.opId,
      agent: params.agent,
      kind: params.kind,
      chainId: params.expectedChainId ?? hederaTestnet.id,
      contract: params.address,
      sender,
      functionName: params.functionName,
      valueWeibars: (params.valueWeibars ?? 0n).toString(),
      nonce: existingNonce,
      hash: existingHash,
      status,
      error,
      createdAt: now,
      updatedAt: now,
    });
    return { opId: params.opId, status, hash: existingHash, nonce: existingNonce, events: [], error };
  }
}

/**
 * Reliable, idempotent, receipt-verified contract transaction executor.
 * Validates chain ID, contract bytecode, simulates calls, serializes wallet nonces,
 * tracks operation lifecycle in durable storage, and never auto-resends uncertain writes.
 */
export async function executeContractTx<TReconciled = unknown>(
  params: ExecuteContractTxParams<TReconciled>,
): Promise<TxExecutionResult<TReconciled>> {
  const store = params.store ?? defaultStore;
  const publicClient = params.publicClient ?? (defaultPublicClient as unknown as TxPublicClientLike);
  const expectedChainId = params.expectedChainId ?? hederaTestnet.id;
  const valueWeibars = params.valueWeibars ?? 0n;

  if (!/^0x[0-9a-fA-F]{40}$/.test(params.address) || params.address === "0x0000000000000000000000000000000000000000") {
    throw new Error(`Invalid contract address: ${params.address}`);
  }

  let walletClient = params.walletClient;
  if (!walletClient) {
    if (!params.privateKey) throw new Error("Either walletClient or privateKey is required");
    const built = walletFor(params.privateKey);
    walletClient = built.client as unknown as TxWalletClientLike;
  }
  const sender = walletClient.account.address;

  return withWalletLock(sender, async () => {
    const existing = store.getPendingOp(params.opId);
    if (existing) {
      if (existing.status === "confirmed" || existing.status === "reconciled") {
        return {
          opId: params.opId,
          status: existing.status,
          hash: existing.hash,
          blockNumber: existing.blockNumber ? BigInt(existing.blockNumber) : undefined,
          nonce: existing.nonce,
          events: [],
        };
      }
      if ((existing.status === "submitted" || existing.status === "pending" || existing.status === "unknown") && existing.hash) {
        return reconcileExistingHash(params, publicClient, store, existing.hash, sender, existing.nonce);
      }
      if (existing.status === "prepared") {
        const knownHash = existing.signedTxHash ?? existing.hash;
        if (knownHash) {
          return reconcileExistingHash(params, publicClient, store, knownHash, sender, existing.nonce);
        }
        if (existing.nonce !== undefined) {
          const latestNonce = await withRetry(() =>
            publicClient.getTransactionCount({ address: sender, blockTag: "latest" }),
          );
          if (latestNonce > existing.nonce) {
            const error = `Prepared tx ${params.opId} at nonce ${existing.nonce} was consumed before hash persistence; refusing duplicate broadcast`;
            await store.upsertPendingOp({
              ...existing,
              status: "unknown",
              error,
              updatedAt: Date.now(),
            });
            return { opId: params.opId, status: "unknown", nonce: existing.nonce, events: [], error };
          }
        }
      }
    }

    const chainId = await withRetry(() => publicClient.getChainId());
    if (chainId !== expectedChainId) {
      throw new Error(`Chain mismatch: expected ${expectedChainId}, connected to ${chainId}`);
    }

    const code = await withRetry(() => publicClient.getCode({ address: params.address }));
    if (!code || code === "0x") {
      throw new Error(`No deployed bytecode at contract address ${params.address}`);
    }

    if (params.simulate !== false) {
      await publicClient.simulateContract({
        address: params.address,
        abi: params.abi,
        functionName: params.functionName,
        args: params.args,
        value: valueWeibars,
        account: sender,
      });
    }

    const nonce = await withRetry(() => publicClient.getTransactionCount({ address: sender, blockTag: "pending" }));
    const createdAt = Date.now();
    let hash: Hex;

    if (walletClient!.signTransaction && publicClient.sendRawTransaction) {
      const data = encodeFunctionData({
        abi: params.abi,
        functionName: params.functionName,
        args: params.args,
      });
      const baseTx = {
        to: params.address,
        data,
        value: valueWeibars,
        nonce,
        account: walletClient!.account,
        chain: hederaTestnet,
      };
      const preparedTx = walletClient!.prepareTransactionRequest
        ? await walletClient!.prepareTransactionRequest(baseTx)
        : baseTx;
      const serialized = await walletClient!.signTransaction(preparedTx);
      const precomputedHash = keccak256(serialized);
      await store.upsertPendingOp({
        opId: params.opId,
        agent: params.agent,
        kind: params.kind,
        chainId,
        contract: params.address,
        sender,
        functionName: params.functionName,
        valueWeibars: valueWeibars.toString(),
        nonce,
        hash: precomputedHash,
        signedTxHash: precomputedHash,
        preBroadcast: true,
        status: "prepared",
        createdAt,
        updatedAt: createdAt,
      });
      hash = await publicClient.sendRawTransaction({ serializedTransaction: serialized });
    } else {
      await store.upsertPendingOp({
        opId: params.opId,
        agent: params.agent,
        kind: params.kind,
        chainId,
        contract: params.address,
        sender,
        functionName: params.functionName,
        valueWeibars: valueWeibars.toString(),
        nonce,
        status: "prepared",
        createdAt,
        updatedAt: createdAt,
      });

      hash = await walletClient!.writeContract({
        address: params.address,
        abi: params.abi,
        functionName: params.functionName,
        args: params.args,
        value: valueWeibars,
        nonce,
        account: walletClient!.account,
      });
    }

    await store.upsertPendingOp({
      opId: params.opId,
      agent: params.agent,
      kind: params.kind,
      chainId,
      contract: params.address,
      sender,
      functionName: params.functionName,
      valueWeibars: valueWeibars.toString(),
      nonce,
      hash,
      status: "submitted",
      createdAt,
      updatedAt: Date.now(),
    });

    let receipt: TransactionReceipt;
    try {
      receipt = await publicClient.waitForTransactionReceipt({
        hash,
        timeout: params.receiptTimeoutMs ?? 30_000,
      });
    } catch (err) {
      const outcomeStatus: TxLifecycleStatus = isReceiptTimeout(err)
        ? "pending"
        : isReplacedError(err)
          ? "unknown"
          : "unknown";
      const errorMsg = err instanceof Error ? err.message : String(err);
      await store.upsertPendingOp({
        opId: params.opId,
        agent: params.agent,
        kind: params.kind,
        chainId,
        contract: params.address,
        sender,
        functionName: params.functionName,
        valueWeibars: valueWeibars.toString(),
        nonce,
        hash,
        status: outcomeStatus,
        error: errorMsg,
        createdAt,
        updatedAt: Date.now(),
      });
      return {
        opId: params.opId,
        status: outcomeStatus,
        hash,
        nonce,
        events: [],
        error: errorMsg,
      };
    }

    if (receipt.status !== "success") {
      await store.upsertPendingOp({
        opId: params.opId,
        agent: params.agent,
        kind: params.kind,
        chainId,
        contract: params.address,
        sender,
        functionName: params.functionName,
        valueWeibars: valueWeibars.toString(),
        nonce,
        hash,
        status: "reverted",
        blockNumber: receipt.blockNumber.toString(),
        error: "Transaction reverted on-chain",
        createdAt,
        updatedAt: Date.now(),
      });
      return {
        opId: params.opId,
        status: "reverted",
        hash,
        blockNumber: receipt.blockNumber,
        nonce,
        events: [],
        error: "Transaction reverted on-chain",
      };
    }

    const decoded = parseEventLogs({ abi: params.abi, logs: receipt.logs as Log[] });
    const reconciled = params.reconcile ? await params.reconcile(receipt, decoded) : undefined;
    const finalStatus: TxLifecycleStatus = params.reconcile ? "reconciled" : "confirmed";

    await store.upsertPendingOp({
      opId: params.opId,
      agent: params.agent,
      kind: params.kind,
      chainId,
      contract: params.address,
      sender,
      functionName: params.functionName,
      valueWeibars: valueWeibars.toString(),
      nonce,
      hash,
      status: finalStatus,
      blockNumber: receipt.blockNumber.toString(),
      createdAt,
      updatedAt: Date.now(),
    });

    return {
      opId: params.opId,
      status: finalStatus,
      hash,
      blockNumber: receipt.blockNumber,
      nonce,
      events: decoded.map((d) => ({ eventName: d.eventName, args: d.args })),
      reconciled,
    };
  });
}

/** Convenience assertion wrapper when caller requires a confirmed/reconciled transaction. */
export function assertTxSucceeded<T>(res: TxExecutionResult<T>): TxExecutionResult<T> & { hash: Hex } {
  if ((res.status !== "confirmed" && res.status !== "reconciled") || !res.hash) {
    throw new Error(`Transaction ${res.opId} did not confirm (${res.status}): ${res.error ?? "unknown"}`);
  }
  return res as TxExecutionResult<T> & { hash: Hex };
}
