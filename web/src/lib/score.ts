import { verifyTypedData } from "viem";
import { poolAddress } from "./chain";

export const scoreDomain = {
  name: "CommonScore",
  version: "1",
  chainId: 296,
  verifyingContract: poolAddress,
} as const;

export const scoreTypes = {
  Score: [
    { name: "agent", type: "address" },
    { name: "score", type: "uint256" },
    { name: "limit", type: "uint256" },
    { name: "feeBps", type: "uint256" },
    { name: "updatedAt", type: "uint256" },
  ],
} as const;

export interface ScoreReport {
  agent: `0x${string}`;
  score: string | number;
  limit: string;
  feeBps: string | number;
  updatedAt: string | number;
  issuer: `0x${string}`;
  signature: `0x${string}`;
}

export async function verifyReport(report: ScoreReport): Promise<boolean> {
  return verifyTypedData({
    address: report.issuer,
    domain: scoreDomain,
    types: scoreTypes,
    primaryType: "Score",
    message: {
      agent: report.agent,
      score: BigInt(report.score),
      limit: BigInt(report.limit),
      feeBps: BigInt(report.feeBps),
      updatedAt: BigInt(report.updatedAt),
    },
    signature: report.signature,
  });
}
