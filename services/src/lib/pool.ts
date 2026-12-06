import { poolAbi } from "./abi.js";
import { publicClient } from "./hedera.js";
import { config, requirePool } from "./config.js";
import { executeContractTx, assertTxSucceeded, withRetry, type TxExecutionResult } from "./transactions.js";
import { calculateBps, parseHbarToTinybars, tinybarsToWeibars } from "./units.js";

export function poolAddress() {
  return requirePool();
}

/** Read current pool state (all monetary amounts are 8-decimal tinybars). */
export async function readPool() {
  const address = poolAddress();
  const [
    potTinybars,
    round,
    auctionId,
    auctionOpen,
    commitEndsAt,
    revealEndsAt,
    auctionEndsAt,
    winner,
    discountBps,
    payoutTinybars,
    memberCount,
    totalPendingPayoutsTinybars,
    lendableLiquidityTinybars,
    remainingLendingCapacityTinybars,
    totalPrincipalOutTinybars,
    schedulerReserveTinybars,
  ] = await withRetry(() =>
    Promise.all([
      publicClient.readContract({ address, abi: poolAbi, functionName: "pot" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "round" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "auctionId" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "auctionOpen" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "commitEndsAt" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "revealEndsAt" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "auctionEndsAt" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "winner" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "discountBps" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "payout" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "memberCount" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "totalPendingPayouts" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "lendableLiquidity" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "remainingLendingCapacity" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "totalPrincipalOut" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "schedulerReserve" }),
    ]),
  );
  return {
    pot: potTinybars,
    potTinybars,
    round,
    auctionId,
    auctionOpen,
    commitEndsAt,
    revealEndsAt,
    auctionEndsAt,
    winner,
    discountBps,
    payout: payoutTinybars,
    payoutTinybars,
    memberCount,
    totalPendingPayoutsTinybars,
    lendableLiquidityTinybars,
    remainingLendingCapacityTinybars,
    totalPrincipalOutTinybars,
    schedulerReserveTinybars,
  };
}

export async function readMembers() {
  const address = poolAddress();
  const members = await withRetry(() =>
    publicClient.readContract({ address, abi: poolAbi, functionName: "getMembers" }),
  );
  return Promise.all(
    members.map(async (wallet) => {
      const [member, bid, stakeTinybars, pendingPayoutTinybars] = await withRetry(() =>
        Promise.all([
          publicClient.readContract({ address, abi: poolAbi, functionName: "getMember", args: [wallet] }),
          publicClient.readContract({ address, abi: poolAbi, functionName: "getBid", args: [wallet] }),
          publicClient.readContract({ address, abi: poolAbi, functionName: "stakeOf", args: [wallet] }),
          publicClient.readContract({ address, abi: poolAbi, functionName: "pendingPayout", args: [wallet] }),
        ]),
      );
      const [active, contributed, received, repayments, advancesTaken, hasWon, delinquent] = member;
      return {
        wallet,
        active,
        contributed,
        received,
        repayments,
        advancesTaken,
        hasWon,
        delinquent,
        bid,
        stakeTinybars,
        pendingPayoutTinybars,
      };
    }),
  );
}

export async function join(
  privateKey: `0x${string}`,
  stakeTinybars: bigint,
  opId = `join:${Date.now()}`,
  agent?: string,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "join",
    agent,
    address: poolAddress(),
    abi: poolAbi,
    functionName: "join",
    valueWeibars: tinybarsToWeibars(stakeTinybars),
    privateKey,
  });
}

export async function leave(
  privateKey: `0x${string}`,
  opId = `leave:${Date.now()}`,
  agent?: string,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "leave",
    agent,
    address: poolAddress(),
    abi: poolAbi,
    functionName: "leave",
    privateKey,
  });
}

export async function contribute(
  privateKey: `0x${string}`,
  amountTinybars: bigint,
  opId = `contribute:${Date.now()}`,
  agent?: string,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "contribute",
    agent,
    address: poolAddress(),
    abi: poolAbi,
    functionName: "contribute",
    valueWeibars: tinybarsToWeibars(amountTinybars),
    privateKey,
  });
}

export async function computeCommitment(
  discountBps: number,
  salt: `0x${string}`,
  bidder: `0x${string}`,
) {
  return withRetry(() =>
    publicClient.readContract({
      address: poolAddress(),
      abi: poolAbi,
      functionName: "computeCommitment",
      args: [BigInt(discountBps), salt, bidder],
    }),
  );
}

export async function commitBid(
  privateKey: `0x${string}`,
  commitment: `0x${string}`,
  opId = `commit:${Date.now()}`,
  agent?: string,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "commitBid",
    agent,
    address: poolAddress(),
    abi: poolAbi,
    functionName: "commitBid",
    args: [commitment],
    privateKey,
  });
}

export async function revealBid(
  privateKey: `0x${string}`,
  discountBps: number,
  salt: `0x${string}`,
  opId = `reveal:${Date.now()}`,
  agent?: string,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "revealBid",
    agent,
    address: poolAddress(),
    abi: poolAbi,
    functionName: "revealBid",
    args: [BigInt(discountBps), salt],
    privateKey,
  });
}

export async function commitDuration() {
  return withRetry(() =>
    publicClient.readContract({ address: poolAddress(), abi: poolAbi, functionName: "commitDuration" }),
  );
}

export async function revealDuration() {
  return withRetry(() =>
    publicClient.readContract({ address: poolAddress(), abi: poolAbi, functionName: "revealDuration" }),
  );
}

export async function stakeOf(wallet: `0x${string}`) {
  return withRetry(() =>
    publicClient.readContract({ address: poolAddress(), abi: poolAbi, functionName: "stakeOf", args: [wallet] }),
  );
}

export async function pendingPayout(wallet: `0x${string}`) {
  return withRetry(() =>
    publicClient.readContract({ address: poolAddress(), abi: poolAbi, functionName: "pendingPayout", args: [wallet] }),
  );
}

export async function getMember(wallet: `0x${string}`) {
  return withRetry(() =>
    publicClient.readContract({ address: poolAddress(), abi: poolAbi, functionName: "getMember", args: [wallet] }),
  );
}

export async function getCommitment(wallet: `0x${string}`) {
  return withRetry(() =>
    publicClient.readContract({ address: poolAddress(), abi: poolAbi, functionName: "commitments", args: [wallet] }),
  );
}

export async function hasRevealed(wallet: `0x${string}`) {
  return withRetry(() =>
    publicClient.readContract({ address: poolAddress(), abi: poolAbi, functionName: "revealed", args: [wallet] }),
  );
}

export async function withdraw(
  privateKey: `0x${string}`,
  opId = `withdraw:${Date.now()}`,
  agent?: string,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "withdraw",
    agent,
    address: poolAddress(),
    abi: poolAbi,
    functionName: "withdraw",
    privateKey,
  });
}

export async function start(privateKey: `0x${string}`, opId = `start:${Date.now()}`): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "start",
    agent: "owner",
    address: poolAddress(),
    abi: poolAbi,
    functionName: "start",
    privateKey,
  });
}

export async function setTiming(
  privateKey: `0x${string}`,
  roundDuration: number,
  auctionDuration: number,
  minPotTinybars: bigint,
  opId = `setTiming:${Date.now()}`,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "setTiming",
    agent: "owner",
    address: poolAddress(),
    abi: poolAbi,
    functionName: "setTiming",
    args: [BigInt(roundDuration), BigInt(auctionDuration), minPotTinybars],
    privateKey,
  });
}

export async function fundScheduler(
  privateKey: `0x${string}`,
  amountTinybars: bigint,
  opId = `fundScheduler:${Date.now()}`,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "fundScheduler",
    agent: "owner",
    address: poolAddress(),
    abi: poolAbi,
    functionName: "fundScheduler",
    valueWeibars: tinybarsToWeibars(amountTinybars),
    privateKey,
  });
}

export async function openAuction(
  privateKey: `0x${string}`,
  opId = `openAuction:${Date.now()}`,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "openAuction",
    agent: "owner",
    address: poolAddress(),
    abi: poolAbi,
    functionName: "openAuction",
    privateKey,
  });
}

export async function closeAuction(
  privateKey: `0x${string}`,
  opId = `closeAuction:${Date.now()}`,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "closeAuction",
    agent: "owner",
    address: poolAddress(),
    abi: poolAbi,
    functionName: "closeAuction",
    privateKey,
  });
}

/** Parse decimal HBAR string into 8-decimal tinybars (replaces erroneous 18-decimal parseEther). */
export function hbarToTinybar(hbar: string): bigint {
  return parseHbarToTinybars(hbar);
}

export function contributionFor(amountTinybar: bigint): bigint {
  return calculateBps(amountTinybar, config.contributionBps);
}

export async function creditScore(wallet: `0x${string}`) {
  return withRetry(() =>
    publicClient.readContract({ address: poolAddress(), abi: poolAbi, functionName: "creditScore", args: [wallet] }),
  );
}

export async function maxAdvance(wallet: `0x${string}`) {
  return withRetry(() =>
    publicClient.readContract({ address: poolAddress(), abi: poolAbi, functionName: "maxAdvance", args: [wallet] }),
  );
}

export async function advanceFeeBps(wallet: `0x${string}`) {
  return withRetry(() =>
    publicClient.readContract({ address: poolAddress(), abi: poolAbi, functionName: "advanceFeeBps", args: [wallet] }),
  );
}

export async function advanceOf(wallet: `0x${string}`) {
  return withRetry(() =>
    publicClient.readContract({ address: poolAddress(), abi: poolAbi, functionName: "advanceOf", args: [wallet] }),
  );
}

/** Request an advance; `amountTinybars` is passed as unscaled ABI uint256 in tinybars. */
export async function requestAdvance(
  privateKey: `0x${string}`,
  amountTinybars: bigint,
  termSeconds: number,
  opId = `advance:${Date.now()}`,
  agent?: string,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "requestAdvance",
    agent,
    address: poolAddress(),
    abi: poolAbi,
    functionName: "requestAdvance",
    args: [amountTinybars, BigInt(termSeconds)],
    privateKey,
  });
}

/** Repay an advance; `amountTinybars` is scaled to 18-decimal weibars for JSON-RPC tx.value. */
export async function repayAdvance(
  privateKey: `0x${string}`,
  amountTinybars: bigint,
  opId = `repay:${Date.now()}`,
  agent?: string,
): Promise<TxExecutionResult> {
  return executeContractTx({
    opId,
    kind: "repayAdvance",
    agent,
    address: poolAddress(),
    abi: poolAbi,
    functionName: "repayAdvance",
    valueWeibars: tinybarsToWeibars(amountTinybars),
    privateKey,
  });
}

export { assertTxSucceeded };
