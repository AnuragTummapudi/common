import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { privateKeyToAccount } from "viem/accounts";
import { loadOwner, requirePool } from "./lib/config.js";
import { poolAbi } from "./lib/abi.js";
import { publicClient, hashscanTx } from "./lib/hedera.js";
import { assertTxSucceeded, executeContractTx, withRetry } from "./lib/transactions.js";

const TRANSFER_ABI = [
  ...poolAbi,
  { name: "pendingOwner", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { name: "transferOwnership", type: "function", stateMutability: "nonpayable", inputs: [{ name: "newOwner", type: "address" }], outputs: [] },
  { name: "acceptOwnership", type: "function", stateMutability: "nonpayable", inputs: [], outputs: [] },
] as const;

async function main() {
  const args = process.argv.slice(2);
  const executeTransfer = args.includes("--execute");
  const acceptTransfer = args.includes("--accept");

  const pool = requirePool();
  const owner = loadOwner();
  const currentOwnerEvm = privateKeyToAccount(owner.privateKey).address;

  const [onchainOwner, onchainPending] = await withRetry(() =>
    Promise.all([
      publicClient.readContract({ address: pool, abi: TRANSFER_ABI, functionName: "owner" }),
      publicClient.readContract({ address: pool, abi: TRANSFER_ABI, functionName: "pendingOwner" }),
    ]),
  );

  const newKey = process.env.NEW_OWNER_PRIVATE_KEY as `0x${string}` | undefined;
  const newOwnerTarget = process.env.NEW_OWNER_EVM_ADDRESS || (newKey && /^0x[0-9a-fA-F]{64}$/.test(newKey) ? privateKeyToAccount(newKey).address : undefined);

  console.log("=== CommonPool Two-Step Ownership Transfer ===");
  console.log({
    pool,
    onchainOwner,
    onchainPendingOwner: onchainPending,
    configuredOwnerEvm: currentOwnerEvm,
    proposedNewOwnerEvm: newOwnerTarget ?? "(unset — set NEW_OWNER_PRIVATE_KEY or NEW_OWNER_EVM_ADDRESS in .env)",
  });

  if (!executeTransfer && !acceptTransfer) {
    console.log("Dry-run only — no ownership change executed. Configure a fresh testnet ECDSA key in .env and pass `-- --execute` (step 1) then `-- --accept` (step 2).");
    return;
  }

  if (executeTransfer) {
    if (!newOwnerTarget || !/^0x[0-9a-fA-F]{40}$/.test(newOwnerTarget)) {
      throw new Error("NEW_OWNER_PRIVATE_KEY or NEW_OWNER_EVM_ADDRESS required to initiate transferOwnership()");
    }
    if (onchainOwner.toLowerCase() !== currentOwnerEvm.toLowerCase()) {
      throw new Error(`Current OWNER_PRIVATE_KEY (${currentOwnerEvm}) does not match onchain owner (${onchainOwner})`);
    }
    const res = assertTxSucceeded(
      await executeContractTx({
        opId: `ownership:transfer:${newOwnerTarget}:${Date.now()}`,
        kind: "transferOwnership",
        agent: "owner",
        address: pool,
        abi: TRANSFER_ABI,
        functionName: "transferOwnership",
        args: [newOwnerTarget as `0x${string}`],
        privateKey: owner.privateKey,
      }),
    );
    console.log("Step 1 transferOwnership tx:", hashscanTx(res.hash));
  }

  if (acceptTransfer) {
    if (!newKey || !/^0x[0-9a-fA-F]{64}$/.test(newKey)) {
      throw new Error("NEW_OWNER_PRIVATE_KEY required to execute step 2 acceptOwnership()");
    }
    const res = assertTxSucceeded(
      await executeContractTx({
        opId: `ownership:accept:${Date.now()}`,
        kind: "acceptOwnership",
        agent: "new_owner",
        address: pool,
        abi: TRANSFER_ABI,
        functionName: "acceptOwnership",
        privateKey: newKey,
      }),
    );
    console.log("Step 2 acceptOwnership tx:", hashscanTx(res.hash));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
