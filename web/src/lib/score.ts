import { verifyTypedData } from "viem";
import { poolAddress } from "./chain";

export const DEFAULT_SCORE_MAX_AGE_SECONDS = 300;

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

export interface ScoreVerificationResult {
  validSignature: boolean;
  fresh: boolean;
  ageSeconds: number;
  maxAgeSeconds: number;
  reason?: string;
}

/**
 * Independently verify EIP-712 signature AND enforce report freshness against signed `updatedAt`.
 * Supplementary off-chain fields are NOT covered by this signature.
 */
export async function verifyReportWithFreshness(
  report: ScoreReport,
  maxAgeSeconds = DEFAULT_SCORE_MAX_AGE_SECONDS,
): Promise<ScoreVerificationResult> {
  const validSignature = await verifyTypedData({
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

  const updatedAtSec = Number(report.updatedAt);
  const nowSec = Math.floor(Date.now() / 1000);
  const ageSeconds = Number.isFinite(updatedAtSec) ? nowSec - updatedAtSec : Number.POSITIVE_INFINITY;
  const fresh = ageSeconds >= -60 && ageSeconds <= maxAgeSeconds;

  return {
    validSignature,
    fresh,
    ageSeconds,
    maxAgeSeconds,
    reason: !validSignature
      ? "Invalid EIP-712 CommonScore/1 signature"
      : !fresh
        ? `Signed report expired (age ${ageSeconds}s > ${maxAgeSeconds}s maxAge)`
        : undefined,
  };
}

export async function verifyReport(report: ScoreReport): Promise<boolean> {
  const res = await verifyReportWithFreshness(report);
  return res.validSignature && res.fresh;
}
