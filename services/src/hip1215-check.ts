import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { loadOwner, requirePool, config } from "./lib/config.js";
import { publicClient, hashscanTx } from "./lib/hedera.js";
import { poolAbi } from "./lib/abi.js";
import { fundScheduler, readPool } from "./lib/pool.js";
import { assertTxSucceeded } from "./lib/transactions.js";
import { formatTinybarsToHbar, parseHbarToTinybars, weibarsToTinybars, WEIBARS_PER_TINYBAR } from "./lib/units.js";

const EXTRA_SCHEDULER_ABI = [
  ...poolAbi,
  { name: "SCHEDULED_GAS", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "schedulePending", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "bool" }] },
  { name: "activeSchedule", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { name: "nextScheduledAt", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "totalStakes", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "totalPendingPayouts", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "auctionLockedPot", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "unexpectedSurplus", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
] as const;

export async function inspectHip1215Status() {
  const addr = requirePool();
  const [
    pool,
    gasPriceWeibars,
    contractBalWeibars,
    scheduledGas,
    schedulePending,
    activeSchedule,
    nextScheduledAt,
    totalStakes,
    totalPendingPayouts,
    auctionLockedPot,
    unexpectedSurplus,
  ] = await Promise.all([
    readPool(),
    publicClient.getGasPrice(),
    publicClient.getBalance({ address: addr }),
    publicClient.readContract({ address: addr, abi: EXTRA_SCHEDULER_ABI, functionName: "SCHEDULED_GAS" }),
    publicClient.readContract({ address: addr, abi: EXTRA_SCHEDULER_ABI, functionName: "schedulePending" }),
    publicClient.readContract({ address: addr, abi: EXTRA_SCHEDULER_ABI, functionName: "activeSchedule" }),
    publicClient.readContract({ address: addr, abi: EXTRA_SCHEDULER_ABI, functionName: "nextScheduledAt" }),
    publicClient.readContract({ address: addr, abi: EXTRA_SCHEDULER_ABI, functionName: "totalStakes" }),
    publicClient.readContract({ address: addr, abi: EXTRA_SCHEDULER_ABI, functionName: "totalPendingPayouts" }),
    publicClient.readContract({ address: addr, abi: EXTRA_SCHEDULER_ABI, functionName: "auctionLockedPot" }),
    publicClient.readContract({ address: addr, abi: EXTRA_SCHEDULER_ABI, functionName: "unexpectedSurplus" }),
  ]);

  const contractBalTinybars = weibarsToTinybars(contractBalWeibars, "floor");
  const protectedLiabilitiesTinybars = totalStakes + totalPendingPayouts + auctionLockedPot + unexpectedSurplus;
  const maxGasHoldWeibars = scheduledGas * gasPriceWeibars;
  const maxGasHoldTinybars = (maxGasHoldWeibars + WEIBARS_PER_TINYBAR - 1n) / WEIBARS_PER_TINYBAR;
  const bufferTinybars = parseHbarToTinybars("0.5"); // conservative fee buffer
  const recommendedReserveTinybars = maxGasHoldTinybars + bufferTinybars;
  const currentReserveTinybars = pool.schedulerReserveTinybars;
  const additionalNeededTinybars =
    recommendedReserveTinybars > currentReserveTinybars ? recommendedReserveTinybars - currentReserveTinybars : 0n;

  // Query Mirror Node for activeSchedule metadata if non-zero
  let scheduleMirror: Record<string, unknown> | null = null;
  if (activeSchedule !== "0x0000000000000000000000000000000000000000") {
    const num = BigInt(activeSchedule).toString();
    const sid = `0.0.${num}`;
    const res = await fetch(`${config.mirrorUrl}/api/v1/schedules/${sid}`, { signal: AbortSignal.timeout(4000) }).catch(() => null);
    if (res?.ok) {
      scheduleMirror = (await res.json()) as Record<string, unknown>;
    }
  }

  return {
    poolAddress: addr,
    scheduledGas: scheduledGas.toString(),
    gasPriceWeibars: gasPriceWeibars.toString(),
    upfrontGasHoldTinybars: maxGasHoldTinybars.toString(),
    recommendedReserveTinybars: recommendedReserveTinybars.toString(),
    currentSchedulerReserveTinybars: currentReserveTinybars.toString(),
    additionalNeededTinybars: additionalNeededTinybars.toString(),
    contractBalanceTinybars: contractBalTinybars.toString(),
    protectedLiabilitiesTinybars: protectedLiabilitiesTinybars.toString(),
    lendableLiquidityTinybars: pool.lendableLiquidityTinybars.toString(),
    schedulePending,
    activeSchedule,
    nextScheduledAt: nextScheduledAt.toString(),
    scheduleMirror,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const execute = args.includes("--execute") && process.env.HIP1215_FUND_CONFIRMED === "1";
  const maxBudgetTinybars = parseHbarToTinybars(process.env.HIP1215_MAX_BUDGET_HBAR || "2.5");
  const status = await inspectHip1215Status();

  console.log("=== HIP-1215 Native Scheduling Diagnostic ===");
  console.log({
    pool: status.poolAddress,
    scheduledGas: status.scheduledGas,
    gasPriceWeibars: status.gasPriceWeibars,
    upfrontGasHoldHbar: formatTinybarsToHbar(BigInt(status.upfrontGasHoldTinybars)),
    recommendedReserveHbar: formatTinybarsToHbar(BigInt(status.recommendedReserveTinybars)),
    currentReserveHbar: formatTinybarsToHbar(BigInt(status.currentSchedulerReserveTinybars)),
    additionalNeededHbar: formatTinybarsToHbar(BigInt(status.additionalNeededTinybars)),
    protectedLiabilitiesHbar: formatTinybarsToHbar(BigInt(status.protectedLiabilitiesTinybars)),
    schedulePending: status.schedulePending,
    activeSchedule: status.activeSchedule,
    scheduleId: status.scheduleMirror?.schedule_id ?? null,
    schedulePayer: status.scheduleMirror?.payer_account_id ?? null,
    scheduleExecutedAt: status.scheduleMirror?.executed_timestamp ?? null,
  });

  if (!execute) {
    console.log("Read-only inspection complete. Protected member stakes, auction payouts, and lending liquidity are never used for scheduling fees.");
    console.log(`To top up via fundScheduler() only (max ${formatTinybarsToHbar(maxBudgetTinybars)} HBAR budget): HIP1215_FUND_CONFIRMED=1 npm --workspace services run hip1215:check -- --execute`);
    return;
  }

  const needed = BigInt(status.additionalNeededTinybars);
  if (needed === 0n) {
    console.log("Scheduler reserve already meets recommended upfront hold.");
    return;
  }
  const estTotal = needed + parseHbarToTinybars("0.4"); // include tx gas estimate
  if (estTotal > maxBudgetTinybars) {
    throw new Error(
      `Required top-up + gas (~${formatTinybarsToHbar(estTotal)} HBAR) exceeds approved remaining budget (${formatTinybarsToHbar(maxBudgetTinybars)} HBAR). Explicit budget increase required.`,
    );
  }

  const owner = loadOwner();
  const res = assertTxSucceeded(await fundScheduler(owner.privateKey, needed, `p5:fundScheduler:${Date.now()}`));
  console.log("fundScheduler tx:", hashscanTx(res.hash));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
