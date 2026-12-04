import { readFileSync } from "node:fs";
import { parseEther } from "viem";
import { loadOwner } from "./lib/config.js";
import { publicClient, walletFor, hashscanContract } from "./lib/hedera.js";

const SCHEDULER = "0x000000000000000000000000000000000000016b";

async function main() {
  const owner = loadOwner();
  const { client, account } = walletFor(owner.privateKey);

  const artifactPath = new URL("../../contracts/out/CommonPool.sol/CommonPool.json", import.meta.url);
  const artifact = JSON.parse(readFileSync(artifactPath, "utf8")) as {
    abi: unknown[];
    bytecode: { object: `0x${string}` };
  };

  const hash = await client.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode.object,
    args: [SCHEDULER],
    value: parseEther("10"),
    account,
  });
  console.log("deploy tx:", hash);

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  console.log("CommonPool deployed at:", receipt.contractAddress);
  console.log("HashScan:", hashscanContract(receipt.contractAddress!));
  console.log("\nAdd this to .env:\nPOOL_ADDRESS=" + receipt.contractAddress);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
