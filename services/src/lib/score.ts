import { privateKeyToAccount } from "viem/accounts";
import { publicClient } from "./hedera.js";
import { poolAbi } from "./abi.js";
import { poolAddress } from "./pool.js";
import { withRetry } from "./transactions.js";

export interface ScoreReport {
  agent: `0x${string}`;
  score: number;
  limit: string; // tinybars (8 decimals)
  feeBps: number;
  contributed: string; // tinybars (8 decimals)
  received: string; // tinybars (8 decimals)
  repayments: number;
  advances: number;
  delinquent: boolean;
  updatedAt: number;
}

const DOMAIN_NAME = "CommonScore";
const DOMAIN_VERSION = "1";

export function scoreDomain() {
  return {
    name: DOMAIN_NAME,
    version: DOMAIN_VERSION,
    chainId: 296,
    verifyingContract: poolAddress(),
  } as const;
}

export const scoreTypes = {
  Score: [
    { name: "agent", type: "address" },
    { name: "score", type: "uint256" },
    { name: "limit", type: "uint256" },
    { name: "feeBps", type: "uint256" },
    { name: "updatedAt", type: "uint256" },
  ],
} as const;

export async function computeScore(agent: `0x${string}`): Promise<ScoreReport> {
  const address = poolAddress();
  const [score, limit, feeBps, member] = await withRetry(() =>
    Promise.all([
      publicClient.readContract({ address, abi: poolAbi, functionName: "creditScore", args: [agent] }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "maxAdvance", args: [agent] }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "advanceFeeBps", args: [agent] }),
      publicClient.readContract({ address, abi: poolAbi, functionName: "getMember", args: [agent] }),
    ]),
  );
  const [active, contributed, received, repayments, advancesTaken, , delinquent] = member;

  return {
    agent,
    score: Number(score),
    limit: limit.toString(),
    feeBps: Number(feeBps),
    contributed: contributed.toString(),
    received: received.toString(),
    repayments: Number(repayments),
    advances: Number(advancesTaken),
    delinquent: Boolean(delinquent) || !active,
    updatedAt: Math.floor(Date.now() / 1000),
  };
}

export async function signScore(report: ScoreReport, privateKey: `0x${string}`) {
  const account = privateKeyToAccount(privateKey);
  const signature = await account.signTypedData({
    domain: scoreDomain(),
    types: scoreTypes,
    primaryType: "Score",
    message: {
      agent: report.agent,
      score: BigInt(report.score),
      limit: BigInt(report.limit),
      feeBps: BigInt(report.feeBps),
      updatedAt: BigInt(report.updatedAt),
    },
  });
  return { issuer: account.address, signature };
}
