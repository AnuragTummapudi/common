import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { startAgentService } from "./lib/agent-server.js";

export function startEcho() {
  return startAgentService("echo", () => ({ score: 0.63, label: "bullish" }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  startEcho().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
