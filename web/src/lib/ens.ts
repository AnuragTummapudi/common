import {
  decodeFunctionResult,
  encodeFunctionData,
  namehash,
  parseAbi,
  toHex,
  type Address,
} from "viem";
import { normalize, packetToBytes } from "viem/ens";
import { ensParent, sepoliaClient } from "./chain";

export const ENSV2_UNIVERSAL_RESOLVER_SEPOLIA: Address = "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe";

const universalResolverAbi = parseAbi([
  "function resolve(bytes name, bytes data) view returns (bytes result, address resolver)",
]);

const textAbi = parseAbi([
  "function text(bytes32 node, string key) view returns (string)",
]);

export interface EnsProfile {
  name: string;
  resolver?: Address;
  source: "ensv2" | "ensv1-fallback" | "unset";
  context?: string;
  endpoint?: string;
  bureauUrl?: string;
  bureauIssuer?: string;
  strategy?: string;
  hederaAccount?: string;
  hederaNetwork?: string;
  score?: string;
  creditScore?: string;
  creditRisk?: string;
  recommendedLimit?: string;
  contributed?: string;
  received?: string;
  model?: string;
}

const KEYS = [
  "agent-context",
  "agent-endpoint[web]",
  "common.bureau.url",
  "common.bureau.issuer",
  "common.strategy",
  "hedera.account",
  "hedera.network",
  "common.score",
  "common.credit.score",
  "common.credit.risk",
  "common.credit.recommended_limit",
  "common.contributed",
  "common.received",
  "common.model",
] as const;

async function readTextViaUniversalResolverV2(
  fqdn: string,
  key: string,
): Promise<{ value: string | null; resolver?: Address }> {
  try {
    const norm = normalize(fqdn);
    const dnsName = toHex(packetToBytes(norm));
    const callData = encodeFunctionData({
      abi: textAbi,
      functionName: "text",
      args: [namehash(norm), key],
    });
    const [rawResult, resolver] = await sepoliaClient.readContract({
      address: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      abi: universalResolverAbi,
      functionName: "resolve",
      args: [dnsName, callData],
    });
    if (!rawResult || rawResult === "0x") {
      return { value: null, resolver };
    }
    const decoded = decodeFunctionResult({
      abi: textAbi,
      functionName: "text",
      data: rawResult,
    });
    return { value: decoded ? String(decoded) : null, resolver };
  } catch {
    return { value: null };
  }
}

export async function loadEns(agent: string): Promise<EnsProfile> {
  const name = `${agent}.${ensParent}`;
  let resolvedByV2 = false;
  let resolverAddress: Address | undefined;

  const values = await Promise.all(
    KEYS.map(async (key) => {
      const v2 = await readTextViaUniversalResolverV2(name, key);
      if (v2.resolver && v2.resolver !== "0x0000000000000000000000000000000000000000") {
        resolvedByV2 = true;
        resolverAddress = v2.resolver;
      }
      if (v2.value) return v2.value;
      try {
        return await sepoliaClient.getEnsText({ name, key });
      } catch {
        return null;
      }
    }),
  );

  const hasAny = values.some((v) => v !== null && v !== "");
  return {
    name,
    resolver: resolverAddress,
    source: resolvedByV2 ? "ensv2" : hasAny ? "ensv1-fallback" : "unset",
    context: values[0] ?? undefined,
    endpoint: values[1] ?? undefined,
    bureauUrl: values[2] ?? undefined,
    bureauIssuer: values[3] ?? undefined,
    strategy: values[4] ?? undefined,
    hederaAccount: values[5] ?? undefined,
    hederaNetwork: values[6] ?? undefined,
    score: values[7] ?? undefined,
    creditScore: values[8] ?? undefined,
    creditRisk: values[9] ?? undefined,
    recommendedLimit: values[10] ?? undefined,
    contributed: values[11] ?? undefined,
    received: values[12] ?? undefined,
    model: values[13] ?? undefined,
  };
}
