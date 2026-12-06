import { startAgentService } from "./lib/agent-server.js";

export function startAtlas() {
  return startAgentService("atlas", () => ({ asset: "HBAR", price: 0.42 }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startAtlas().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
