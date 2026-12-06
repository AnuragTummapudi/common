import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createPublicClient, http, type Address, type Hex, type PublicClient } from "viem";
import { sepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { config, loadAgents, loadBuyer } from "./lib/config.js";
import { ENSV2_SEPOLIA, assertPublicEndpointUrl, resolveEnsV2Text } from "./lib/ensv2.js";
import { DEFAULT_SCORE_TTL_SECONDS, scoreDomain, scoreTypes } from "./lib/score.js";
import { verifyTypedData } from "viem";

export interface EnsDiscoveryResult {
  ensName: string;
  resolvedVia: Address;
  resolverAddress: Address;
  bureauUrl: string;
  trustedIssuer: Address;
  hederaAccountId: string | null;
  hederaNetwork: string | null;
  issuersEndpointOk: boolean;
  httpChallengeStatus: number;
  purchasedReport?: Record<string, unknown>;
  signatureValid?: boolean;
  fresh?: boolean;
  transaction?: string;
}

export interface DiscoverDeps {
  sepoliaClient?: PublicClient;
  universalResolver?: Address;
  resolveTextFn?: (fqdn: string, key: string) => Promise<{ value: string | null; resolver: Address | null }>;
  fetchFn?: typeof fetch;
  paidFetch?: (url: string) => Promise<Response>;
  targetAgentAddress?: Address;
}

/**
 * Pure ENS-driven Credit Bureau consumer flow:
 * Never hardcodes endpoints; resolves `score.<parent>` through UniversalResolverV2 on Sepolia,
 * validates issuer & public URL metadata, inspects HTTP 402 challenge, and verifies EIP-712 + freshness.
 */
export async function discoverBureauViaEns(
  ensName = `score.${config.ensParent}`,
  deps: DiscoverDeps = {},
): Promise<EnsDiscoveryResult> {
  const pub =
    deps.sepoliaClient ??
    createPublicClient({ chain: sepolia, transport: http(config.sepoliaRpcUrl) });
  const ur = deps.universalResolver ?? ENSV2_SEPOLIA.universalResolverV2;
  const resolveText =
    deps.resolveTextFn ?? ((fqdn, key) => resolveEnsV2Text(pub, fqdn, key, ur));
  const f = deps.fetchFn ?? fetch;

  const [urlRec, issuerRec, accountRec, networkRec] = await Promise.all([
    resolveText(ensName, "common.bureau.url"),
    resolveText(ensName, "common.bureau.issuer"),
    resolveText(ensName, "hedera.account"),
    resolveText(ensName, "hedera.network"),
  ]);

  if (!urlRec.value || !urlRec.resolver) {
    throw new Error(`ENSv2 discovery failed: ${ensName} missing common.bureau.url on UniversalResolverV2 (${ur})`);
  }
  if (!issuerRec.value || !/^0x[0-9a-fA-F]{40}$/.test(issuerRec.value)) {
    throw new Error(`ENSv2 discovery failed: ${ensName} missing valid common.bureau.issuer`);
  }

  const bureauUrl = assertPublicEndpointUrl(urlRec.value);
  const trustedIssuer = issuerRec.value as Address;

  const issuersRes = await f(`${bureauUrl}/issuers`, { signal: AbortSignal.timeout(5000) });
  const issuersJson = issuersRes.ok
    ? ((await issuersRes.json()) as { issuers?: string[] })
    : { issuers: [] };
  const issuersEndpointOk = Boolean(
    issuersRes.ok &&
      (issuersJson.issuers ?? []).some((a) => a.toLowerCase() === trustedIssuer.toLowerCase()),
  );
  if (!issuersEndpointOk) {
    throw new Error(`Discovered endpoint ${bureauUrl} issuer list does not match ENS common.bureau.issuer ${trustedIssuer}`);
  }

  const probeAddr = deps.targetAgentAddress ?? privateKeyToAccount(loadAgents()[0].privateKey).address;
  const challengeRes = await f(`${bureauUrl}/score?address=${probeAddr}`, { signal: AbortSignal.timeout(5000) });

  let purchasedReport: Record<string, unknown> | undefined;
  let signatureValid: boolean | undefined;
  let fresh: boolean | undefined;

  if (deps.paidFetch) {
    const res = await deps.paidFetch(`${bureauUrl}/score?address=${probeAddr}`);
    if (!res.ok) throw new Error(`Paid ENS discovery call failed: HTTP ${res.status}`);
    purchasedReport = (await res.json()) as Record<string, unknown>;
    const updatedAt = Number(purchasedReport.updatedAt);
    const nowSec = Math.floor(Date.now() / 1000);
    fresh = Number.isFinite(updatedAt) && nowSec - updatedAt <= DEFAULT_SCORE_TTL_SECONDS;
    signatureValid = await verifyTypedData({
      address: trustedIssuer,
      domain: scoreDomain(),
      types: scoreTypes,
      primaryType: "Score",
      message: {
        agent: purchasedReport.agent as Address,
        score: BigInt(purchasedReport.score as string),
        limit: BigInt(purchasedReport.limit as string),
        feeBps: BigInt(purchasedReport.feeBps as string),
        updatedAt: BigInt(purchasedReport.updatedAt as string),
      },
      signature: purchasedReport.signature as Hex,
    });
  }

  return {
    ensName,
    resolvedVia: ur,
    resolverAddress: urlRec.resolver,
    bureauUrl,
    trustedIssuer,
    hederaAccountId: accountRec.value,
    hederaNetwork: networkRec.value,
    issuersEndpointOk,
    httpChallengeStatus: challengeRes.status,
    purchasedReport,
    signatureValid,
    fresh,
  };
}

async function main() {
  const targetName = process.argv[2] || `score.${config.ensParent === "common.eth" ? "commoncredit.eth" : config.ensParent}`;
  let paidFetch: DiscoverDeps["paidFetch"];

  if (process.argv.includes("--buy")) {
    const buyer = loadBuyer();
    const { wrapFetchWithPayment } = await import("@x402/fetch");
    const { x402Client } = await import("@x402/core/client");
    const { ExactHederaScheme } = await import("@x402/hedera/exact/client");
    const { createClientHederaSigner, PrivateKey } = await import("@x402/hedera");
    const signer = createClientHederaSigner(
      buyer.accountId,
      PrivateKey.fromStringECDSA(buyer.privateKey),
      { network: "hedera:testnet" },
    );
    const client = new x402Client()
      .register("hedera:*", new ExactHederaScheme(signer))
      .setSpendControls({
        allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: config.priceTinybar }],
      });
    paidFetch = wrapFetchWithPayment(fetch, client);
  }

  const res = await discoverBureauViaEns(targetName, { paidFetch });
  console.log("=== ENSv2 Discovery Result ===");
  console.log(JSON.stringify(res, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error("ENSv2 discovery failed:", err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
