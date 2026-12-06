import { createPublicClient, defineChain, http, parseAbi } from "viem";
import { sepolia } from "viem/chains";

export const hederaTestnet = defineChain({
  id: 296,
  name: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: { default: { http: [import.meta.env.VITE_HEDERA_RPC_URL || "https://testnet.hashio.io/api"] } },
  blockExplorers: { default: { name: "HashScan", url: "https://hashscan.io/testnet" } },
});

const rawPool = import.meta.env.VITE_POOL_ADDRESS || "";
export const poolAddress = (/^0x[0-9a-fA-F]{40}$/.test(rawPool)
  ? rawPool
  : "0x0000000000000000000000000000000000000000") as `0x${string}`;
export const isConfigured = poolAddress !== "0x0000000000000000000000000000000000000000";
const rawTopic = import.meta.env.VITE_HCS_TOPIC_ID || "";
export const topicId = /^\d+\.\d+\.\d+$/.test(rawTopic) && !rawTopic.includes("xxxxx") ? rawTopic : "";
export const mirrorUrl = import.meta.env.VITE_HEDERA_MIRROR_URL || "https://testnet.mirrornode.hedera.com";
export const ensParent = import.meta.env.VITE_ENS_PARENT || "commoncredit.eth";
export const scoreApiUrl = (import.meta.env.VITE_SCORE_API_URL || "").replace(/\/+$/, "");

export function sepoliaEnsAppUrl(name: string): string {
  return `https://sepolia.app.ens.domains/${encodeURIComponent(name)}`;
}

export const AGENT_STRATEGIES: Record<string, "conservative" | "growth" | "opportunistic"> = {
  atlas: "conservative",
  echo: "growth",
  nova: "opportunistic",
};

export type DataSourceStatus = "Live" | "Simulated" | "Unverified" | "Pending" | "Failed";

export const hederaClient = createPublicClient({
  chain: hederaTestnet,
  transport: http(import.meta.env.VITE_HEDERA_RPC_URL || "https://testnet.hashio.io/api"),
});

export const sepoliaClient = createPublicClient({
  chain: sepolia,
  transport: http(import.meta.env.VITE_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com"),
});

export const poolAbi = parseAbi([
  "function pot() view returns (uint256)",
  "function round() view returns (uint256)",
  "function auctionId() view returns (uint256)",
  "function auctionOpen() view returns (bool)",
  "function commitEndsAt() view returns (uint256)",
  "function revealEndsAt() view returns (uint256)",
  "function auctionEndsAt() view returns (uint256)",
  "function winner() view returns (address)",
  "function discountBps() view returns (uint256)",
  "function payout() view returns (uint256)",
  "function pendingPayout(address) view returns (uint256)",
  "function memberCount() view returns (uint256)",
  "function joinStake() view returns (uint256)",
  "function getMembers() view returns (address[])",
  "function getMember(address) view returns (bool active, uint256 contributed, uint256 received, uint256 repayments, uint256 advancesTaken, bool hasWon, bool delinquent)",
  "function getBid(address) view returns (uint256)",
  "function stakeOf(address) view returns (uint256)",
  "function totalStakes() view returns (uint256)",
  "function creditScore(address) view returns (uint256)",
  "function maxAdvance(address) view returns (uint256)",
  "function advanceFeeBps(address) view returns (uint256)",
  "function advanceOf(address) view returns (uint256 principal, uint256 fee, uint256 repaid, uint256 dueAt, bool active)",
]);

export interface MemberView {
  wallet: `0x${string}`;
  active: boolean;
  contributed: bigint;
  received: bigint;
  repayments: bigint;
  advancesTaken: bigint;
  hasWon: boolean;
  delinquent: boolean;
  bid: bigint;
  stake: bigint;
}

export interface CreditView {
  score: bigint;
  limit: bigint;
  feeBps: bigint;
  principal: bigint;
  fee: bigint;
  repaid: bigint;
  dueAt: bigint;
  active: boolean;
}

export interface PoolView {
  pot: bigint;
  round: bigint;
  auctionOpen: boolean;
  commitEndsAt: bigint;
  revealEndsAt: bigint;
  auctionEndsAt: bigint;
  winner: `0x${string}`;
  discountBps: bigint;
  payout: bigint;
  memberCount: bigint;
}

export async function loadPool(): Promise<PoolView> {
  if (!isConfigured) return demoPool();
  const [pot, round, auctionOpen, commitEndsAt, revealEndsAt, auctionEndsAt, winner, discountBps, payout, memberCount] =
    await Promise.all([
      hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "pot" }),
      hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "round" }),
      hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "auctionOpen" }),
      hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "commitEndsAt" }),
      hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "revealEndsAt" }),
      hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "auctionEndsAt" }),
      hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "winner" }),
      hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "discountBps" }),
      hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "payout" }),
      hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "memberCount" }),
    ]);
  return { pot, round, auctionOpen, commitEndsAt, revealEndsAt, auctionEndsAt, winner, discountBps, payout, memberCount };
}

export async function loadMembers(): Promise<MemberView[]> {
  if (!isConfigured) return demoMembers();
  const members = await hederaClient.readContract({
    address: poolAddress,
    abi: poolAbi,
    functionName: "getMembers",
  });
  return Promise.all(
    members.map(async (wallet) => {
      const [member, bid, stake] = await Promise.all([
        hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "getMember", args: [wallet] }),
        hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "getBid", args: [wallet] }),
        hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "stakeOf", args: [wallet] }),
      ]);
      const [active, contributed, received, repayments, advancesTaken, hasWon, delinquent] = member;
      return { wallet, active, contributed, received, repayments, advancesTaken, hasWon, delinquent, bid, stake };
    }),
  );
}

export function formatHbar(tinybars: bigint): string {
  const neg = tinybars < 0n;
  const abs = neg ? -tinybars : tinybars;
  const whole = abs / 10n ** 8n;
  const frac = (abs % 10n ** 8n).toString().padStart(8, "0").slice(0, 4);
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

/** HCS ledger amounts are recorded in tinybar (8 decimals), matching Hedera EVM internal units. */
export function formatTinybar(tinybar: bigint): string {
  return formatHbar(tinybar);
}

export function parseHbarToTinybars(hbarDecimal: string): bigint {
  const trimmed = hbarDecimal.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    throw new Error("Invalid HBAR amount");
  }
  const [wholePart, fracPart = ""] = trimmed.split(".");
  if (fracPart.length > 8) {
    throw new Error("Max 8 decimal places (1 tinybar) supported on Hedera");
  }
  return BigInt(wholePart) * 10n ** 8n + BigInt(fracPart.padEnd(8, "0"));
}

export function tinybarsToWeibars(tinybars: bigint): bigint {
  return tinybars * 10_000_000_000n;
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** Shortens raw 0x addresses for compact UI slots while preserving named agents. */
export function displayAgent(value?: string | null): string {
  if (!value) return "—";
  const trimmed = value.trim();
  if (/^0x[0-9a-fA-F]{12,}$/.test(trimmed)) return shortAddress(trimmed);
  return trimmed;
}

export async function loadCredit(wallet: `0x${string}`): Promise<CreditView> {
  if (!isConfigured) return demoCredit(wallet);
  const [score, limit, feeBps, advance] = await Promise.all([
    hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "creditScore", args: [wallet] }),
    hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "maxAdvance", args: [wallet] }),
    hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "advanceFeeBps", args: [wallet] }),
    hederaClient.readContract({ address: poolAddress, abi: poolAbi, functionName: "advanceOf", args: [wallet] }),
  ]);
  const [principal, fee, repaid, dueAt, active] = advance;
  return { score, limit, feeBps, principal, fee, repaid, dueAt, active };
}

function demoCredit(wallet: `0x${string}`): CreditView {
  const idx = demoMembers().findIndex((m) => m.wallet === wallet);
  const scores = [610n, 530n, 690n];
  const limits = [1_800_000n, 1_200_000n, 2_100_000n]; // 8-decimal tinybars
  const i = idx >= 0 ? idx : 0;
  return {
    score: scores[i],
    limit: limits[i],
    feeBps: 1200n - scores[i] / 2n,
    principal: 0n,
    fee: 0n,
    repaid: 0n,
    dueAt: 0n,
    active: false,
  };
}

// ── Demo data (used until VITE_POOL_ADDRESS is set; 8-decimal tinybars) ──
const DEMO_NOW = Math.floor(Date.now() / 1000);

function demoPool(): PoolView {
  return {
    pot: 8_420_000n, // 0.0842 HBAR
    round: 4n,
    auctionOpen: true,
    commitEndsAt: BigInt(DEMO_NOW - 5),
    revealEndsAt: BigInt(DEMO_NOW + 90),
    auctionEndsAt: BigInt(DEMO_NOW + 90),
    winner: "0x0000000000000000000000000000000000000000",
    discountBps: 0n,
    payout: 0n,
    memberCount: 3n,
  };
}

function demoMembers(): MemberView[] {
  return [
    {
      wallet: "0xA11CE0000000000000000000000000000000A11C",
      active: true,
      contributed: 3_100_000n, // 0.0310 HBAR
      received: 0n,
      repayments: 2n,
      advancesTaken: 3n,
      hasWon: false,
      delinquent: false,
      bid: 4800n,
      stake: 1_000_000n, // 0.0100 HBAR
    },
    {
      wallet: "0xEC00000000000000000000000000000000000EC0",
      active: true,
      contributed: 2_740_000n, // 0.0274 HBAR
      received: 0n,
      repayments: 1n,
      advancesTaken: 1n,
      hasWon: false,
      delinquent: false,
      bid: 2400n,
      stake: 1_000_000n,
    },
    {
      wallet: "0x4E0A000000000000000000000000000000004E0A",
      active: true,
      contributed: 2_580_000n, // 0.0258 HBAR
      received: 0n,
      repayments: 3n,
      advancesTaken: 4n,
      hasWon: false,
      delinquent: false,
      bid: 5000n,
      stake: 1_000_000n,
    },
  ];
}
