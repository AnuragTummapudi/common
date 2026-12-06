import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { loadAgents } from "./lib/config.js";
import { assertTxSucceeded, requestAdvance, maxAdvance } from "./lib/pool.js";
import { hashscanTx } from "./lib/hedera.js";
import { privateKeyToAccount } from "viem/accounts";

const STORE = "data/relayed.json";

export interface RelayedApprovalRequest {
  requestId: string;
  sourceChainId: number;
  governedAccount: `0x${string}`;
  action: "requestAdvance";
  borrowerAgent: string;
  recipient: `0x${string}`;
  amountTinybars: string;
  notBeforeEpoch: number;
  expiresAtEpoch: number;
  committeeInnerStatus: "COMPLETED" | "REJECTED" | "PENDING";
  committeeTxHash: string;
}

export interface RelayedRecord {
  txHash: string;
  agent: string;
  borrower: string;
  amountTinybars: string;
  sourceChainId: number;
  governedAccount: string;
  committeeTxHash: string;
  relayedAt: string;
}

function loadStore(storePath = STORE): Record<string, RelayedRecord> {
  if (!existsSync(storePath)) return {};
  try {
    return JSON.parse(readFileSync(storePath, "utf8")) as Record<string, RelayedRecord>;
  } catch {
    return {};
  }
}

function saveStoreAtomic(store: Record<string, RelayedRecord>, storePath = STORE): void {
  mkdirSync(dirname(storePath), { recursive: true });
  const tmp = `${storePath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(store, null, 2));
  renameSync(tmp, storePath);
}

/**
 * Trusted Sepolia-to-Hedera governance relayer (MVP cross-chain bridge).
 * Validates source chain, governed account, inner COMPLETED outcome, recipient parity,
 * expiry, timelock, and replay protection BEFORE invoking Hedera requestAdvance.
 */
export async function executeRelayedAdvance(
  req: RelayedApprovalRequest,
  opts: {
    storePath?: string;
    expectedGovernedAccount?: `0x${string}`;
    nowEpoch?: number;
    submitAdvance?: (agentPrivateKey: `0x${string}`, amountTinybars: bigint, opId: string, agentName: string) => Promise<{ status: string; hash: string }>;
  } = {},
): Promise<{ executed: boolean; reason?: string; txHash?: string }> {
  const now = opts.nowEpoch ?? Math.floor(Date.now() / 1000);
  const storePath = opts.storePath ?? STORE;

  if (req.sourceChainId !== 11155111) {
    return { executed: false, reason: `Invalid source chain ${req.sourceChainId}; expected Sepolia (11155111)` };
  }
  if (req.committeeInnerStatus !== "COMPLETED") {
    return { executed: false, reason: `Committee inner status is ${req.committeeInnerStatus}; refusing relay` };
  }
  if (req.action !== "requestAdvance") {
    return { executed: false, reason: `Unsupported action ${req.action}` };
  }
  if (opts.expectedGovernedAccount && req.governedAccount.toLowerCase() !== opts.expectedGovernedAccount.toLowerCase()) {
    return { executed: false, reason: "Governed account mismatch" };
  }
  if (req.notBeforeEpoch > 0 && now < req.notBeforeEpoch) {
    return { executed: false, reason: `Timelock active until ${req.notBeforeEpoch}` };
  }
  if (req.expiresAtEpoch <= now) {
    return { executed: false, reason: `Approval expired at ${req.expiresAtEpoch}` };
  }
  if (!/^\d+$/.test(req.amountTinybars) || BigInt(req.amountTinybars) <= 0n) {
    return { executed: false, reason: "Invalid amountTinybars" };
  }

  const store = loadStore(storePath);
  if (store[req.requestId]) {
    return { executed: false, reason: `Replay blocked: ${req.requestId} already relayed (${store[req.requestId].txHash})`, txHash: store[req.requestId].txHash };
  }

  const agent = loadAgents().find((a) => a.name === req.borrowerAgent);
  if (!agent) {
    return { executed: false, reason: `Unknown agent ${req.borrowerAgent}` };
  }
  const borrowerAddr = privateKeyToAccount(agent.privateKey).address;
  if (req.recipient.toLowerCase() !== borrowerAddr.toLowerCase()) {
    return { executed: false, reason: `Recipient ${req.recipient} does not match borrower ${borrowerAddr}` };
  }

  const amountTinybars = BigInt(req.amountTinybars);
  const limit = opts.submitAdvance ? amountTinybars : await maxAdvance(borrowerAddr);
  if (amountTinybars > limit) {
    return { executed: false, reason: `Requested ${amountTinybars} exceeds Hedera Pool limit ${limit}` };
  }

  const res = opts.submitAdvance
    ? await opts.submitAdvance(agent.privateKey, amountTinybars, `relay:${req.requestId}`, agent.name)
    : assertTxSucceeded(await requestAdvance(agent.privateKey, amountTinybars, 3600, `relay:${req.requestId}`, agent.name));

  store[req.requestId] = {
    txHash: res.hash,
    agent: req.borrowerAgent,
    borrower: borrowerAddr,
    amountTinybars: amountTinybars.toString(),
    sourceChainId: req.sourceChainId,
    governedAccount: req.governedAccount,
    committeeTxHash: req.committeeTxHash,
    relayedAt: new Date().toISOString(),
  };
  saveStoreAtomic(store, storePath);
  return { executed: true, txHash: res.hash };
}

async function main() {
  const [requestId, amountRaw, agentName, notBeforeRaw, expiresRaw, committeeTx] = process.argv.slice(2);
  if (!requestId || !amountRaw || !agentName || !/^\d+$/.test(amountRaw)) {
    console.error("usage: npm run relay -- <requestId> <amountTinybar> <agent> [notBeforeEpoch] [expiresEpoch] [committeeTx]");
    process.exit(1);
  }
  const governedAccount = (process.env.BLOXCHAIN_ACCOUNT_ADDRESS || "") as `0x${string}`;
  if (!/^0x[0-9a-fA-F]{40}$/.test(governedAccount)) {
    throw new Error("BLOXCHAIN_ACCOUNT_ADDRESS required before relaying governed approvals");
  }
  const agent = loadAgents().find((a) => a.name === agentName);
  if (!agent) throw new Error(`unknown agent ${agentName}`);
  const borrower = privateKeyToAccount(agent.privateKey).address;

  const res = await executeRelayedAdvance({
    requestId,
    sourceChainId: 11155111,
    governedAccount,
    action: "requestAdvance",
    borrowerAgent: agentName,
    recipient: borrower,
    amountTinybars: amountRaw,
    notBeforeEpoch: Number(notBeforeRaw || 0),
    expiresAtEpoch: Number(expiresRaw || Math.floor(Date.now() / 1000) + 3600),
    committeeInnerStatus: "COMPLETED",
    committeeTxHash: committeeTx || "manual-cli",
  });
  if (!res.executed) {
    console.error("[relay] rejected:", res.reason);
    process.exitCode = 1;
    return;
  }
  console.log(`[relay] ${requestId} -> ${agentName} ${amountRaw} tinybars tx=${hashscanTx(res.txHash!)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
