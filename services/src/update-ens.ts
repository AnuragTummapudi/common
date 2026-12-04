import { createWalletClient, http, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { normalize, packetToBytes } from "viem/ens";
import { config, loadAgents, loadOwner } from "./lib/config.js";
import { computeScore } from "./lib/score.js";

const resolverAbi = [
  {
    name: "setText",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "name", type: "bytes" },
      { name: "key", type: "string" },
      { name: "value", type: "string" },
    ],
    outputs: [],
  },
] as const;

async function main() {
  const resolver = process.env.ENS_RESOLVER_ADDRESS;
  if (!resolver || !/^0x[0-9a-fA-F]{40}$/.test(resolver)) {
    throw new Error("ENS_RESOLVER_ADDRESS is required (the Permissioned Resolver for your account)");
  }

  const owner = loadOwner();
  const account = privateKeyToAccount(owner.privateKey);
  const client = createWalletClient({
    account,
    chain: sepolia,
    transport: http(config.sepoliaRpcUrl),
  });

  for (const agent of loadAgents()) {
    const name = normalize(`${agent.name}.${config.ensParent}`);
    const dnsName = toHex(packetToBytes(name));
    const address = privateKeyToAccount(agent.privateKey).address;
    const report = await computeScore(address);

    const records: Record<string, string> = {
      "agent-context": [
        `# ${agent.name}`,
        `Common credit agent. Sells ${agent.description} over x402 on Hedera.`,
        `Credit score ${report.score}. Advance limit ${report.limit} tinybar. Fee ${report.feeBps} bps.`,
        `Repayments ${report.repayments}. Advances ${report.advances}.`,
      ].join("\n"),
      "agent-endpoint[web]": `http://localhost:${agent.port}${agent.path}`,
      "common.score": String(report.score),
      "common.contributed": report.contributed,
      "common.received": report.received,
      "common.model": `${agent.name}-v1`,
    };

    for (const [key, value] of Object.entries(records)) {
      const hash = await client.writeContract({
        address: resolver as `0x${string}`,
        abi: resolverAbi,
        functionName: "setText",
        args: [dnsName, key, value],
      });
      console.log(`${name} · ${key} → ${hash}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
