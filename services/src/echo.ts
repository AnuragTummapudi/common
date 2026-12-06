import { startAgentService } from "./lib/agent-server.js";

export function startEcho() {
  return startAgentService("echo", () => ({ score: 0.63, label: "bullish" }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startEcho().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
