import { defineChain, createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { config } from "./config.js";

export const hederaTestnet = defineChain({
  id: 296,
  name: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: { default: { http: [config.rpcUrl] } },
  blockExplorers: { default: { name: "HashScan", url: "https://hashscan.io/testnet" } },
});

export const publicClient = createPublicClient({
  chain: hederaTestnet,
  transport: http(config.rpcUrl),
});

export function walletFor(privateKey: `0x${string}`) {
  const account = privateKeyToAccount(privateKey);
  return {
    account,
    client: createWalletClient({ account, chain: hederaTestnet, transport: http(config.rpcUrl) }),
  };
}

export function hashscanTx(hash: string) {
  return `https://hashscan.io/testnet/transaction/${hash}`;
}

export function hashscanContract(address: string) {
  return `https://hashscan.io/testnet/contract/${address}`;
}

export function hashscanTopic(topicId: string) {
  return `https://hashscan.io/testnet/topic/${topicId}`;
}
