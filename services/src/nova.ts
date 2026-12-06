import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { startAgentService } from "./lib/agent-server.js";

export function startNova() {
  return startAgentService("nova", () => ({ risk: 0.21, band: "low" }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  startNova().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
