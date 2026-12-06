/**
 * Centralized Hedera monetary-unit utilities (strictly bigint, zero floating-point math).
 *
 * Hedera unit rules:
 * - Native HBAR / Hedera SDK / x402 / Mirror Node / Hedera EVM (Solidity msg.value & ABI amounts):
 *   8 decimals (tinybars), where 1 HBAR = 100_000_000 tinybars.
 * - Hedera JSON-RPC (hashio, viem writeContract value, eth_getBalance):
 *   18 decimals (weibars), where 1 tinybar = 10_000_000_000 weibars.
 * - Contract ABI uint256 arguments & return values are NOT scaled by JSON-RPC:
 *   they are always passed/returned directly in 8-decimal tinybars.
 */

export const TINYBARS_PER_HBAR = 100_000_000n;
export const WEIBARS_PER_TINYBAR = 10_000_000_000n;
export const WEIBARS_PER_HBAR = TINYBARS_PER_HBAR * WEIBARS_PER_TINYBAR; // 10^18
export const BPS_DENOMINATOR = 10_000n;

/** Parse an HBAR decimal string (up to 8 fractional digits, non-negative) into tinybars. */
export function parseHbarToTinybars(hbarDecimal: string): bigint {
  const trimmed = hbarDecimal.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid HBAR decimal amount: "${hbarDecimal}"`);
  }
  const [wholePart, fracPart = ""] = trimmed.split(".");
  if (fracPart.length > 8) {
    throw new Error(`Sub-tinybar precision (> 8 decimals) is not supported on Hedera: "${hbarDecimal}"`);
  }
  const paddedFrac = fracPart.padEnd(8, "0");
  return BigInt(wholePart) * TINYBARS_PER_HBAR + BigInt(paddedFrac);
}

/** Format tinybars (8 decimals) as an exact HBAR decimal string. */
export function formatTinybarsToHbar(tinybars: bigint, fractionDigits = 8): string {
  if (fractionDigits < 0 || fractionDigits > 8) {
    throw new Error(`fractionDigits must be between 0 and 8, got ${fractionDigits}`);
  }
  const sign = tinybars < 0n ? "-" : "";
  const abs = tinybars < 0n ? -tinybars : tinybars;
  const whole = abs / TINYBARS_PER_HBAR;
  if (fractionDigits === 0) return `${sign}${whole}`;
  const frac = (abs % TINYBARS_PER_HBAR).toString().padStart(8, "0").slice(0, fractionDigits);
  return `${sign}${whole}.${frac}`;
}

/** Convert 8-decimal tinybars to 18-decimal JSON-RPC weibars for tx.value. */
export function tinybarsToWeibars(tinybars: bigint): bigint {
  if (tinybars < 0n) {
    throw new Error(`Negative tinybar amount cannot be converted to weibars: ${tinybars}`);
  }
  return tinybars * WEIBARS_PER_TINYBAR;
}

/** Returns true when a weibar value is non-zero and smaller than 1 tinybar (10^10 weibars). */
export function isSubTinybarWeibars(weibars: bigint): boolean {
  return weibars > 0n && weibars < WEIBARS_PER_TINYBAR;
}

/**
 * Convert 18-decimal JSON-RPC weibars to 8-decimal tinybars.
 * In "exact" mode (default), rejects any sub-tinybar remainder to prevent silent truncation.
 */
export function weibarsToTinybars(weibars: bigint, mode: "exact" | "floor" = "exact"): bigint {
  if (weibars < 0n) {
    throw new Error(`Negative weibar amount cannot be converted to tinybars: ${weibars}`);
  }
  const rem = weibars % WEIBARS_PER_TINYBAR;
  if (mode === "exact" && rem !== 0n) {
    throw new Error(`Weibar amount ${weibars} has sub-tinybar remainder (${rem})`);
  }
  return weibars / WEIBARS_PER_TINYBAR;
}

/** Deterministic integer basis-point calculation: floor(amountTinybars * bps / 10_000). */
export function calculateBps(amountTinybars: bigint, bps: number | bigint): bigint {
  const bpsBig = BigInt(bps);
  if (amountTinybars < 0n) throw new Error("Negative amount in calculateBps");
  if (bpsBig < 0n || bpsBig > BPS_DENOMINATOR) {
    throw new Error(`Invalid basis points: ${bpsBig}`);
  }
  return (amountTinybars * bpsBig) / BPS_DENOMINATOR;
}

/**
 * Compute remaining contribution obligation from cumulative settled revenue so fractional
 * basis-point remainders are preserved across incremental payments without drift.
 */
export function calculateCumulativeContribution(
  cumulativeRevenueTinybars: bigint,
  contributionBps: number | bigint,
  alreadyConfirmedTinybars: bigint,
): { totalRequiredTinybars: bigint; remainingTinybars: bigint } {
  if (alreadyConfirmedTinybars < 0n) {
    throw new Error("Negative alreadyConfirmedTinybars");
  }
  const totalRequiredTinybars = calculateBps(cumulativeRevenueTinybars, contributionBps);
  const remainingTinybars =
    totalRequiredTinybars > alreadyConfirmedTinybars ? totalRequiredTinybars - alreadyConfirmedTinybars : 0n;
  return { totalRequiredTinybars, remainingTinybars };
}

/** Recursively convert bigints into decimal strings for safe JSON serialization. */
export function serializeBigInts<T>(value: T): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map((item) => serializeBigInts(item));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = serializeBigInts(v);
    }
    return out;
  }
  return value;
}
