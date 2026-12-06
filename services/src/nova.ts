import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { startAgentService } from "./lib/agent-server.js";
import { readPool } from "./lib/pool.js";
import { config } from "./lib/config.js";

/**
 * Pool Risk Intelligence feed (live pool utilization & liquidity metrics when POOL_ADDRESS is configured).
 */
export async function computeLivePoolRisk(): Promise<Record<string, unknown>> {
  if (!config.poolAddress || config.poolAddress === "0x0000000000000000000000000000000000000000") {
    return { band: "unconfigured", utilizationBps: 0, live: false };
  }
  try {
    const pool = await readPool();
    const totalEquity = pool.potTinybars + pool.totalPrincipalOutTinybars;
    const utilizationBps =
      totalEquity > 0n ? Number((pool.totalPrincipalOutTinybars * 10_000n) / totalEquity) : 0;
    const band = utilizationBps >= 4_500 ? "elevated" : utilizationBps >= 2_000 ? "moderate" : "low";
    return {
      band,
      utilizationBps,
      potTinybars: pool.potTinybars.toString(),
      lendableLiquidityTinybars: pool.lendableLiquidityTinybars.toString(),
      totalPrincipalOutTinybars: pool.totalPrincipalOutTinybars.toString(),
      round: pool.round.toString(),
      live: true,
    };
  } catch (err) {
    return {
      band: "unavailable",
      live: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function startNova() {
  return startAgentService("nova", () => computeLivePoolRisk());
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  startNova().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
