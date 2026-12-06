import {
  decodeFunctionResult,
  encodeFunctionData,
  keccak256,
  namehash,
  parseAbi,
  toBytes,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { normalize, packetToBytes } from "viem/ens";

export const ENSV2_SEPOLIA = {
  chainId: 11155111,
  ethRegistry: "0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4" as Address,
  rootRegistry: "0xb458d6a3a77919449d03e7a6903c26827c1ec43f" as Address,
  universalResolverV2: "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe" as Address,
  verifiableFactory: "0xda70306c98e97ece36f997a21368e53298572991" as Address,
  userRegistryImpl: "0x0822d199699f0a9d378617817a1439663234a126" as Address,
  permissionedResolverImpl: "0x115eb53f0c60696633855f90b138178fb40b2b2c" as Address,
} as const;

export const ethRegistryV2Abi = parseAbi([
  "function getSubregistry(string label) view returns (address)",
  "function getResolver(string label) view returns (address)",
  "function getTokenId(uint256 id) view returns (uint256)",
  "function latestOwnerOf(uint256 tokenId) view returns (address)",
  "function setSubregistry(uint256 anyId, address registry)",
  "function setResolver(uint256 anyId, address resolver)",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)",
]);

export const permissionedResolverV2Abi = parseAbi([
  "function multicall(bytes[] data) returns (bytes[])",
  "function setText(bytes name, string key, string value)",
  "function text(bytes32 node, string key) view returns (string)",
  "function resolve(bytes name, bytes data) view returns (bytes)",
]);

export const universalResolverV2Abi = parseAbi([
  "function resolve(bytes name, bytes data) view returns (bytes result, address resolver)",
]);

export function encodeDnsNameHex(fqdn: string): Hex {
  const norm = normalize(fqdn);
  return toHex(packetToBytes(norm));
}

export function parentLabelOf(fqdn: string): string {
  const norm = normalize(fqdn);
  return norm.split(".")[0];
}

export interface ParentDomainInspection {
  parentName: string;
  label: string;
  tokenId: string;
  owner: Address;
  subregistry: Address;
  resolver: Address;
}

export async function inspectEnsV2Parent(
  client: PublicClient,
  parentName = "commoncredit.eth",
): Promise<ParentDomainInspection> {
  const label = parentLabelOf(parentName);
  const labelHash = BigInt(keccak256(toBytes(label)));
  const [subregistry, resolver, tokenId] = await Promise.all([
    client.readContract({
      address: ENSV2_SEPOLIA.ethRegistry,
      abi: ethRegistryV2Abi,
      functionName: "getSubregistry",
      args: [label],
    }),
    client.readContract({
      address: ENSV2_SEPOLIA.ethRegistry,
      abi: ethRegistryV2Abi,
      functionName: "getResolver",
      args: [label],
    }),
    client.readContract({
      address: ENSV2_SEPOLIA.ethRegistry,
      abi: ethRegistryV2Abi,
      functionName: "getTokenId",
      args: [labelHash],
    }),
  ]);
  const owner = await client.readContract({
    address: ENSV2_SEPOLIA.ethRegistry,
    abi: ethRegistryV2Abi,
    functionName: "latestOwnerOf",
    args: [tokenId],
  });
  return {
    parentName: normalize(parentName),
    label,
    tokenId: tokenId.toString(),
    owner,
    subregistry,
    resolver,
  };
}

/**
 * Resolve an ENSv2 text record strictly through UniversalResolverV2.resolve(dnsName, textCalldata).
 * Traverses ENSv2 hierarchical registries and PermissionedResolvers automatically.
 */
export async function resolveEnsV2Text(
  client: PublicClient,
  fqdn: string,
  key: string,
  universalResolverAddress: Address = ENSV2_SEPOLIA.universalResolverV2,
): Promise<{ value: string | null; resolver: Address | null }> {
  const norm = normalize(fqdn);
  const dnsName = encodeDnsNameHex(norm);
  const node = namehash(norm);
  const innerCalldata = encodeFunctionData({
    abi: permissionedResolverV2Abi,
    functionName: "text",
    args: [node, key],
  });

  try {
    const [rawResult, resolverAddr] = await client.readContract({
      address: universalResolverAddress,
      abi: universalResolverV2Abi,
      functionName: "resolve",
      args: [dnsName, innerCalldata],
    });
    const decoded = decodeFunctionResult({
      abi: permissionedResolverV2Abi,
      functionName: "text",
      data: rawResult,
    });
    return {
      value: typeof decoded === "string" && decoded.length > 0 ? decoded : null,
      resolver: resolverAddr,
    };
  } catch {
    return { value: null, resolver: null };
  }
}

export function assertPublicEndpointUrl(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error(`Invalid public endpoint URL: ${rawUrl}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (
    parsed.protocol !== "https:" ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".local")
  ) {
    throw new Error(`Refusing non-public/localhost endpoint in ENS record: ${rawUrl}`);
  }
  return cleaned;
}

export interface AgentMetadataInput {
  agentName: string;
  displayName: string;
  description: string;
  strategy: string;
  hederaAccountId: string;
  hederaEvmAddress: Address;
  serviceUrl: string;
  bureauUrl: string;
  bureauIssuer: Address;
  creditScore: number;
  updatedAt: number;
  riskClassification: string;
  recommendedLimitTinybars: string;
}

/** Build ENSIP-26 / Hedera-namespaced text records cleanly separated by update domain. */
export function buildEnsV2AgentRecords(input: AgentMetadataInput): {
  serviceRecords: Record<string, string>;
  creditRecords: Record<string, string>;
  allRecords: Record<string, string>;
} {
  const safeServiceUrl = assertPublicEndpointUrl(input.serviceUrl);
  const safeBureauUrl = assertPublicEndpointUrl(input.bureauUrl);
  const frontendUrl = assertPublicEndpointUrl(process.env.FRONTEND_URL || "https://commoncredit.vercel.app");

  const serviceRecords: Record<string, string> = {
    name: input.displayName,
    description: input.description,
    url: frontendUrl,
    "agent-endpoint[web]": safeServiceUrl,
    "service.url": safeServiceUrl,
    "common.strategy": input.strategy,
    "hedera.account": input.hederaAccountId,
    "hedera.evm_address": input.hederaEvmAddress,
    "hedera.network": "hedera:testnet",
  };

  // Credit snapshot keys should be delegated only to the trusted bureau issuer/attester role
  const creditRecords: Record<string, string> = {
    "common.bureau.url": safeBureauUrl,
    "common.bureau.issuer": input.bureauIssuer,
    "common.credit.score": String(input.creditScore),
    "common.credit.updated_at": String(input.updatedAt),
    "common.credit.risk": input.riskClassification,
    "common.credit.recommended_limit": input.recommendedLimitTinybars,
  };

  return {
    serviceRecords,
    creditRecords,
    allRecords: { ...serviceRecords, ...creditRecords },
  };
}
