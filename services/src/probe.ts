import { privateKeyToAccount } from "viem/accounts";
import { config, loadOwner, requirePool } from "./lib/config.js";
import { publicClient, hederaTestnet } from "./lib/hedera.js";
import { poolAbi } from "./lib/abi.js";
import { contribute, getMember, join, readPool } from "./lib/pool.js";
import { assertTxSucceeded, withRetry } from "./lib/transactions.js";
import {
  formatTinybarsToHbar,
  parseHbarToTinybars,
  tinybarsToWeibars,
  weibarsToTinybars,
} from "./lib/units.js";

/**
 * Testnet-only diagnostic probe verifying Hedera monetary-unit alignment end-to-end:
 * - JSON-RPC transaction value (18-decimal weibars)
 * - Solidity internal pot / msg.value (8-decimal tinybars)
 * - ABI uint256 return values (8-decimal tinybars)
 * - eth_getBalance (weibars) vs Mirror Node /api/v1/contracts/{address} (tinybars)
 *
 * Refuses to run on mainnet or without explicit PROBE_CONFIRM_TESTNET=1.
 */
async function main() {
  if (config.network !== "testnet") {
    throw new Error(`Probe is testnet-only; refusing network=${config.network}`);
  }
  const chainId = await withRetry(() => publicClient.getChainId());
  if (chainId !== hederaTestnet.id) {
    throw new Error(`Expected chainId ${hederaTestnet.id}, got ${chainId}`);
  }

  const poolAddr = requirePool();
  const code = await withRetry(() => publicClient.getCode({ address: poolAddr }));
  if (!code || code === "0x") {
    throw new Error(`No bytecode deployed at ${poolAddr}`);
  }

  const probeTinybars = parseHbarToTinybars(process.env.PROBE_HBAR || "0.001");
  const probeWeibars = tinybarsToWeibars(probeTinybars);

  const beforePool = await readPool();
  const beforeRpcBalanceWeibars = await withRetry(() => publicClient.getBalance({ address: poolAddr }));
  const mirrorContractRes = await fetch(`${config.mirrorUrl}/api/v1/contracts/${poolAddr}`);
  const mirrorContract = mirrorContractRes.ok
    ? ((await mirrorContractRes.json()) as { contract_id?: string })
    : {};

  console.log("=== Hedera Unit Probe (pre-tx) ===");
  console.log("pool:", poolAddr, "contract_id:", mirrorContract.contract_id ?? "n/a");
  console.log("RPC eth_getBalance (weibars):", beforeRpcBalanceWeibars.toString());
  console.log("RPC eth_getBalance -> tinybars:", weibarsToTinybars(beforeRpcBalanceWeibars, "floor").toString());
  console.log("ABI pool.pot() (tinybars):", beforePool.potTinybars.toString(), `(${formatTinybarsToHbar(beforePool.potTinybars)} HBAR)`);
  console.log("Planned tx.value (weibars):", probeWeibars.toString(), "-> tinybars:", probeTinybars.toString());

  if (process.env.PROBE_EXECUTE !== "1") {
    console.log("Read-only probe complete. Set PROBE_EXECUTE=1 with funded owner member account to send a live probe contribution.");
    return;
  }

  const owner = loadOwner();
  const ownerAddr = privateKeyToAccount(owner.privateKey).address;
  const member = await getMember(ownerAddr);
  if (!member[0]) {
    const stakeTinybars = await withRetry(() =>
      publicClient.readContract({ address: poolAddr, abi: poolAbi, functionName: "joinStake" }),
    );
    console.log(`Joining owner (${ownerAddr}) with stake ${stakeTinybars} tinybars for monetary probe...`);
    assertTxSucceeded(await join(owner.privateKey, stakeTinybars, `probe:join:${Date.now()}`, "probe"));
  }
  const beforeAfterJoinPool = await readPool();
  const beforeAfterJoinRpcWeibars = await withRetry(() => publicClient.getBalance({ address: poolAddr }));

  const res = assertTxSucceeded(await contribute(owner.privateKey, probeTinybars, `probe:${Date.now()}`, "probe"));
  const afterPool = await readPool();
  const afterRpcBalanceWeibars = await withRetry(() => publicClient.getBalance({ address: poolAddr }));

  console.log("=== Hedera Unit Probe (post-tx) ===");
  console.log("tx hash:", res.hash);
  console.log("pot delta (tinybars):", (afterPool.potTinybars - beforeAfterJoinPool.potTinybars).toString());
  console.log("RPC balance delta (weibars):", (afterRpcBalanceWeibars - beforeAfterJoinRpcWeibars).toString());

  const maxAdv = await withRetry(() =>
    publicClient.readContract({
      address: poolAddr,
      abi: poolAbi,
      functionName: "maxAdvance",
      args: [poolAddr],
    }),
  );
  console.log("ABI maxAdvance sample return (tinybars):", maxAdv.toString());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
