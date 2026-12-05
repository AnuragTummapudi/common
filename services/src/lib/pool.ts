import { parseEther } from "viem";
import { poolAbi } from "./abi.js";
import { publicClient, walletFor } from "./hedera.js";
import { config, requirePool } from "./config.js";

export function poolAddress() {
  return requirePool();
}

export async function readPool() {
  const address = poolAddress();
  const [pot, round, auctionOpen, commitEndsAt, revealEndsAt, auctionEndsAt, winner, discountBps, payout, memberCount] =
    await Promise.all([
      publicClient.readContract({ address, abi: poolAbi, functionName: "pot" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "round" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "auctionOpen" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "commitEndsAt" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "revealEndsAt" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "auctionEndsAt" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "winner" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "discountBps" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "payout" }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "memberCount" }),
    ]);
  return { pot, round, auctionOpen, commitEndsAt, revealEndsAt, auctionEndsAt, winner, discountBps, payout, memberCount };
}

export async function readMembers() {
  const address = poolAddress();
  const members = await publicClient.readContract({ address, abi: poolAbi, functionName: "getMembers" });
  return Promise.all(
    members.map(async (wallet) => {
      const [member, bid] = await Promise.all([
        publicClient.readContract({ address, abi: poolAbi, functionName: "getMember", args: [wallet] }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "getBid", args: [wallet] }),
      ]);
      const [active, contributed, received, repayments, advancesTaken, hasWon, delinquent] = member;
      return { wallet, active, contributed, received, repayments, advancesTaken, hasWon, delinquent, bid };
    }),
  );
}

export async function join(privateKey: `0x${string}`, stake: bigint) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "join",
    value: stake,
    account,
  });
}

export async function leave(privateKey: `0x${string}`) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "leave",
    account,
  });
}

export async function contribute(privateKey: `0x${string}`, tinybar: bigint) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "contribute",
    value: tinybar,
    account,
  });
}

export async function commitBid(privateKey: `0x${string}`, commitment: `0x${string}`) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "commitBid",
    args: [commitment],
    account,
  });
}

export async function revealBid(privateKey: `0x${string}`, discountBps: number, salt: `0x${string}`) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "revealBid",
    args: [BigInt(discountBps), salt],
    account,
  });
}

export async function commitDuration() {
  return publicClient.readContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "commitDuration",
  });
}

export async function revealDuration() {
  return publicClient.readContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "revealDuration",
  });
}

export async function stakeOf(wallet: `0x${string}`) {
  return publicClient.readContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "stakeOf",
    args: [wallet],
  });
}

export async function withdraw(privateKey: `0x${string}`) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "withdraw",
    account,
  });
}

export async function start(privateKey: `0x${string}`) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "start",
    account,
  });
}

export async function setTiming(
  privateKey: `0x${string}`,
  roundDuration: number,
  auctionDuration: number,
  minPot: bigint,
) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "setTiming",
    args: [BigInt(roundDuration), BigInt(auctionDuration), minPot],
    account,
  });
}

export async function openAuction(privateKey: `0x${string}`) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "openAuction",
    account,
  });
}

export async function closeAuction(privateKey: `0x${string}`) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "closeAuction",
    account,
  });
}

export function hbarToTinybar(hbar: string): bigint {
  return parseEther(hbar);
}

export function contributionFor(amountTinybar: bigint): bigint {
  return (amountTinybar * BigInt(config.contributionBps)) / 10_000n;
}

export async function creditScore(wallet: `0x${string}`) {
  return publicClient.readContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "creditScore",
    args: [wallet],
  });
}

export async function maxAdvance(wallet: `0x${string}`) {
  return publicClient.readContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "maxAdvance",
    args: [wallet],
  });
}

export async function advanceFeeBps(wallet: `0x${string}`) {
  return publicClient.readContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "advanceFeeBps",
    args: [wallet],
  });
}

export async function advanceOf(wallet: `0x${string}`) {
  return publicClient.readContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "advanceOf",
    args: [wallet],
  });
}

export async function requestAdvance(privateKey: `0x${string}`, amount: bigint, termSeconds: number) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "requestAdvance",
    args: [amount, BigInt(termSeconds)],
    account,
  });
}

export async function repayAdvance(privateKey: `0x${string}`, amount: bigint) {
  const { client, account } = walletFor(privateKey);
  return client.writeContract({
    address: poolAddress(),
    abi: poolAbi,
    functionName: "repayAdvance",
    value: amount,
    account,
  });
}
