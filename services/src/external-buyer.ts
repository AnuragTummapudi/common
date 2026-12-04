import { loadExternalBuyer } from "./lib/config.js";
import { buyScore } from "./score-buyer.js";

async function main() {
  const address = process.argv[2];
  if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) {
    console.error("usage: npm run score:buy -- 0xAgentAddress");
    process.exit(1);
  }
  const buyer = loadExternalBuyer();
  const purchase = await buyScore(buyer, address as `0x${string}`);
  console.log(JSON.stringify({ ...purchase.report, verified: purchase.verified, tx: purchase.transaction }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
