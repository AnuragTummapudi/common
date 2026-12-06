import { startAtlas } from "./atlas.js";
import { startEcho } from "./echo.js";
import { startNova } from "./nova.js";
import { startScoreServer } from "./score.js";

async function main() {
  await Promise.all([startAtlas(), startEcho(), startNova(), startScoreServer()]);
  console.log("all four x402 services started");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
