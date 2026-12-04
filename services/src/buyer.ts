import { wrapFetchWithPayment } from "@x402/fetch";
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { config, loadAgents, loadBuyer, type AgentConfig } from "./lib/config.js";

export interface Purchase {
  agent: string;
  data: unknown;
  transaction: string | undefined;
  network: string | undefined;
}

export interface BuyerConfig {
  accountId: string;
  privateKey: `0x${string}`;
}

function makePaidFetch(buyer: BuyerConfig) {
  const signer = createClientHederaSigner(
    buyer.accountId,
    PrivateKey.fromStringECDSA(buyer.privateKey),
    { network: "hedera:testnet" },
  );
  const client = new x402Client()
    .register("hedera:*", new ExactHederaScheme(signer))
    .setSpendControls({
      allowedAssets: [
        { network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: config.priceTinybar },
      ],
    });
  return {
    fetchWithPayment: wrapFetchWithPayment(fetch, client),
    httpClient: new x402HTTPClient(client),
  };
}

export async function buyFrom(agent: AgentConfig, buyer: BuyerConfig = loadBuyer()): Promise<Purchase> {
  const { fetchWithPayment, httpClient } = makePaidFetch(buyer);
  const url = `http://localhost:${agent.port}${agent.path}`;
  const res = await fetchWithPayment(url);
  if (!res.ok) throw new Error(`${agent.name} returned ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const settlement = httpClient.getPaymentSettleResponse((name) => res.headers.get(name));
  return {
    agent: agent.name,
    data,
    transaction: settlement?.transaction,
    network: settlement?.network,
  };
}

async function main() {
  const rounds = Number(process.env.BUY_ROUNDS || "3");
  const agents = loadAgents();
  for (let i = 0; i < rounds; i++) {
    for (const agent of agents) {
      const purchase = await buyFrom(agent);
      console.log(
        `[buy] ${purchase.agent} -> ${JSON.stringify(purchase.data)} tx=${purchase.transaction ?? "n/a"}`,
      );
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
