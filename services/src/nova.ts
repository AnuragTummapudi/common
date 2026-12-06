import { startAgentService } from "./lib/agent-server.js";

export function startNova() {
  return startAgentService("nova", () => ({ risk: 0.21, band: "low" }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startNova().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
