import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { startAgentService } from "./lib/agent-server.js";

export function startAtlas() {
  return startAgentService("atlas", () => ({ asset: "HBAR", price: 0.42 }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  startAtlas().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
