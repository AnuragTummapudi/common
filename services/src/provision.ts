import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { AccountCreateTransaction, AccountId, Client, Hbar, PrivateKey } from "@hiero-ledger/sdk";
import { privateKeyToAccount } from "viem/accounts";
import { config, loadOwner } from "./lib/config.js";
import { isConfiguredEnvValue, readEnvMap, resolveEnvPath, resolveRepoRoot, upsertEnvVars } from "./lib/env-file.js";
import { publicClient, walletFor } from "./lib/hedera.js";
import { withRetry, withWalletLock } from "./lib/transactions.js";
import { formatTinybarsToHbar, parseHbarToTinybars, tinybarsToWeibars } from "./lib/units.js";

export const PROVISION_ROLES = ["atlas", "echo", "nova", "score", "buyer"] as const;
export type ProvisionRole = (typeof PROVISION_ROLES)[number];

export interface ProvisionBudgetPolicy {
  fundingTinybarsByRole: Record<ProvisionRole, bigint>;
  estimatedFeePerCreateTinybars: bigint;
  maxTotalBudgetTinybars: bigint;
  minOwnerReserveTinybars: bigint;
}

export interface ProvisionedAccountMetadata {
  role: ProvisionRole;
  accountId: string;
  evmAddress: `0x${string}`;
  classification: "builder_controlled";
  fundingTinybars: string;
  txId?: string;
  status: "reused" | "created" | "planned_create";
  updatedAt: string;
}

export interface ProvisionPlanSummary {
  dryRun: boolean;
  network: string;
  ownerAccountId: string;
  ownerEvmAddress: `0x${string}`;
  ownerBalanceTinybars: bigint;
  toCreate: ProvisionRole[];
  reused: ProvisionRole[];
  fundingTinybarsTotal: bigint;
  estimatedFeeTotalTinybars: bigint;
  maxRequiredTotalTinybars: bigint;
  maxBudgetTinybars: bigint;
  minOwnerReserveTinybars: bigint;
  projectedOwnerRemainingTinybars: bigint;
  accounts: ProvisionedAccountMetadata[];
}

export interface ProvisionDeps {
  envPath?: string;
  metadataPath?: string;
  execute?: boolean;
  network?: string;
  owner?: { accountId: string; privateKey: `0x${string}` };
  budget?: Partial<ProvisionBudgetPolicy>;
  getOwnerBalanceTinybars?: (owner: { accountId: string; privateKey: `0x${string}` }) => Promise<bigint>;
  createHederaEcdsaAccount?: (params: {
    owner: { accountId: string; privateKey: `0x${string}` };
    role: ProvisionRole;
    newPrivateKey: `0x${string}`;
    fundingTinybars: bigint;
  }) => Promise<{ accountId: string; txId: string; evmAddress: `0x${string}` }>;
}

export function defaultProvisionBudget(): ProvisionBudgetPolicy {
  const defaultPerRole = parseHbarToTinybars(process.env.PROVISION_AGENT_HBAR || "1");
  const fundingTinybarsByRole = {
    atlas: parseHbarToTinybars(process.env.PROVISION_ATLAS_HBAR || formatTinybarsToHbar(defaultPerRole)),
    echo: parseHbarToTinybars(process.env.PROVISION_ECHO_HBAR || formatTinybarsToHbar(defaultPerRole)),
    nova: parseHbarToTinybars(process.env.PROVISION_NOVA_HBAR || formatTinybarsToHbar(defaultPerRole)),
    score: parseHbarToTinybars(process.env.PROVISION_SCORE_HBAR || formatTinybarsToHbar(defaultPerRole)),
    buyer: parseHbarToTinybars(process.env.PROVISION_BUYER_HBAR || formatTinybarsToHbar(defaultPerRole)),
  };
  const transport = (process.env.PROVISION_TRANSPORT || "auto").toLowerCase();
  return {
    fundingTinybarsByRole,
    estimatedFeePerCreateTinybars: parseHbarToTinybars(
      process.env.PROVISION_EST_FEE_HBAR || (transport === "rpc" ? "1.1" : "0.25"),
    ),
    maxTotalBudgetTinybars: parseHbarToTinybars(process.env.PROVISION_MAX_BUDGET_HBAR || "8"),
    minOwnerReserveTinybars: parseHbarToTinybars(process.env.PROVISION_MIN_OWNER_RESERVE_HBAR || "12"),
  };
}

/** Verify a hex ECDSA key works identically in both @hiero-ledger/sdk and viem. */
export function verifySdkAndViemEcdsaKey(privateKeyHex: `0x${string}`): {
  evmAddress: `0x${string}`;
  sdkEvmAddress: string;
  matches: boolean;
} {
  const viemAccount = privateKeyToAccount(privateKeyHex);
  const sdkKey = PrivateKey.fromStringECDSA(privateKeyHex);
  const sdkEvmAddress = `0x${sdkKey.publicKey.toEvmAddress()}`.toLowerCase();
  return {
    evmAddress: viemAccount.address,
    sdkEvmAddress,
    matches: viemAccount.address.toLowerCase() === sdkEvmAddress,
  };
}

export function generateCompatibleEcdsaKey(): { privateKeyHex: `0x${string}`; evmAddress: `0x${string}` } {
  const sdkKey = PrivateKey.generateECDSA();
  const privateKeyHex = `0x${sdkKey.toStringRaw()}` as `0x${string}`;
  const verified = verifySdkAndViemEcdsaKey(privateKeyHex);
  if (!verified.matches) {
    throw new Error("Generated ECDSA key failed Hedera SDK <-> Viem EVM alias parity check");
  }
  return { privateKeyHex, evmAddress: verified.evmAddress };
}

export function resolveMetadataPath(customPath?: string): string {
  return customPath || resolve(resolveRepoRoot(), "services/data/provisioned-accounts.json");
}

function writeMetadataAtomic(metaPath: string, accounts: ProvisionedAccountMetadata[], network: string): void {
  mkdirSync(dirname(metaPath), { recursive: true });
  let existing: Record<string, ProvisionedAccountMetadata> = {};
  if (existsSync(metaPath)) {
    try {
      const parsed = JSON.parse(readFileSync(metaPath, "utf8")) as { accounts?: Record<string, ProvisionedAccountMetadata> };
      existing = parsed.accounts ?? {};
    } catch {
      existing = {};
    }
  }
  for (const a of accounts) {
    existing[a.role] = a;
  }
  const tmp = `${metaPath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(
    tmp,
    JSON.stringify(
      {
        network: `hedera:${network}`,
        updatedAt: new Date().toISOString(),
        classificationNote: "All provisioned accounts below are builder-controlled testnet accounts.",
        accounts: existing,
      },
      null,
      2,
    ),
    "utf8",
  );
  renameSync(tmp, metaPath);
}

async function queryHederaBalanceTinybars(owner: { accountId: string; privateKey: `0x${string}` }): Promise<bigint> {
  const res = await fetch(`${config.mirrorUrl}/api/v1/accounts/${encodeURIComponent(owner.accountId)}`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`Mirror Node balance lookup failed for ${owner.accountId}: HTTP ${res.status}`);
  }
  const data = (await res.json()) as { balance?: { balance?: number | string } };
  if (data.balance?.balance === undefined) {
    throw new Error(`Mirror Node returned no balance field for ${owner.accountId}`);
  }
  return BigInt(data.balance.balance);
}

async function createAccountViaHip583Rpc(params: {
  owner: { accountId: string; privateKey: `0x${string}` };
  role: ProvisionRole;
  newPrivateKey: `0x${string}`;
  fundingTinybars: bigint;
}): Promise<{ accountId: string; txId: string; evmAddress: `0x${string}` }> {
  const { client: ownerWallet, account: ownerAcct } = walletFor(params.owner.privateKey);
  const { client: newWallet, account: newAcct } = walletFor(params.newPrivateKey);

  // Step 1: Transfer fundingTinybars (converted to 18-dec weibars for JSON-RPC tx.value)
  // to the new ECDSA EVM alias to trigger native Hedera HIP-583 account auto-creation.
  const fundingWeibars = tinybarsToWeibars(params.fundingTinybars);
  const fundHash = await withWalletLock(ownerAcct.address, async () => {
    const hash = await ownerWallet.sendTransaction({
      account: ownerAcct,
      to: newAcct.address,
      value: fundingWeibars,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 45_000 });
    if (receipt.status !== "success") {
      throw new Error(`HIP-583 funding tx reverted for ${params.role}: ${hash}`);
    }
    return hash;
  });

  // Step 2: Poll Mirror Node for the created Hedera native account ID (0.0.xxxxxxx)
  let accountId: string | undefined;
  for (let i = 0; i < 15; i++) {
    const res = await fetch(`${config.mirrorUrl}/api/v1/accounts/${newAcct.address}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const json = (await res.json()) as { account?: string };
      if (json.account && /^\d+\.\d+\.\d+$/.test(json.account)) {
        accountId = json.account;
        break;
      }
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  if (!accountId) {
    throw new Error(`Mirror Node did not index HIP-583 account for ${newAcct.address}`);
  }

  // Step 3: Finalize the hollow account's ECDSA public key on-chain by signing a 0-value self-tx
  // so @hiero-ledger/sdk, @x402/hedera, and viem all recognize the ECDSA_SECP256K1 key.
  await withWalletLock(newAcct.address, async () => {
    const finalizeHash = await newWallet.sendTransaction({
      account: newAcct,
      to: newAcct.address,
      value: 0n,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: finalizeHash, timeout: 45_000 });
    if (receipt.status !== "success") {
      throw new Error(`ECDSA finalization tx reverted for ${params.role}: ${finalizeHash}`);
    }
  });

  // Confirm key type & non-zero balance via Mirror Node
  const verifyRes = await withRetry(() =>
    fetch(`${config.mirrorUrl}/api/v1/accounts/${accountId}`, { signal: AbortSignal.timeout(5000) }),
  );
  if (verifyRes.ok) {
    const info = (await verifyRes.json()) as { key?: { _type?: string }; balance?: { balance?: number } };
    if (info.key?._type && !info.key._type.includes("ECDSA")) {
      throw new Error(`Unexpected Hedera key type for ${accountId}: ${info.key._type}`);
    }
  }

  return {
    accountId,
    txId: fundHash,
    evmAddress: newAcct.address,
  };
}

async function createHederaAccountOnTestnet(params: {
  owner: { accountId: string; privateKey: `0x${string}` };
  role: ProvisionRole;
  newPrivateKey: `0x${string}`;
  fundingTinybars: bigint;
}): Promise<{ accountId: string; txId: string; evmAddress: `0x${string}` }> {
  const mode = (process.env.PROVISION_TRANSPORT || "auto").toLowerCase();
  if (mode === "rpc") {
    return createAccountViaHip583Rpc(params);
  }

  const operatorKey = PrivateKey.fromStringECDSA(params.owner.privateKey);
  const newSdkKey = PrivateKey.fromStringECDSA(params.newPrivateKey);
  const client = Client.forTestnet()
    .setMaxAttempts(2)
    .setOperator(AccountId.fromString(params.owner.accountId), operatorKey);
  try {
    const tx = await new AccountCreateTransaction()
      .setECDSAKeyWithAlias(newSdkKey.publicKey)
      .setInitialBalance(Hbar.fromTinybars(params.fundingTinybars.toString()))
      .setAccountMemo(`common:${params.role}:builder_controlled`)
      .execute(client);
    const receipt = await tx.getReceipt(client);
    if (!receipt.accountId) {
      throw new Error(`AccountCreateTransaction for ${params.role} did not return accountId`);
    }
    const verify = verifySdkAndViemEcdsaKey(params.newPrivateKey);
    return {
      accountId: receipt.accountId.toString(),
      txId: tx.transactionId.toString(),
      evmAddress: verify.evmAddress,
    };
  } catch (err) {
    if (mode === "sdk") throw err;
    console.warn(
      `[provision] SDK gRPC unavailable for ${params.role} (${err instanceof Error ? err.message : String(err)}); falling back to HIP-583 JSON-RPC alias provisioning`,
    );
    return createAccountViaHip583Rpc(params);
  } finally {
    client.close();
  }
}

/**
 * Inspect existing credentials, compute budget & owner reserve checks, and (only when
 * `execute: true` on `testnet`) idempotently provision missing agent ECDSA accounts.
 */
export async function runProvisioning(deps: ProvisionDeps = {}): Promise<ProvisionPlanSummary> {
  const network = deps.network ?? config.network;
  if (network !== "testnet") {
    throw new Error(`Provisioning is testnet-only; refusing network=${network}`);
  }

  const execute = deps.execute === true;
  const envPath = deps.envPath ?? resolveEnvPath();
  const metadataPath = resolveMetadataPath(deps.metadataPath);
  const envMap = readEnvMap(envPath);
  const owner = deps.owner ?? loadOwner();

  const ownerCheck = verifySdkAndViemEcdsaKey(owner.privateKey);
  if (!ownerCheck.matches) {
    throw new Error("OWNER_PRIVATE_KEY failed Hedera SDK / Viem ECDSA compatibility check");
  }

  const baseBudget = defaultProvisionBudget();
  const budget: ProvisionBudgetPolicy = {
    ...baseBudget,
    ...deps.budget,
    fundingTinybarsByRole: { ...baseBudget.fundingTinybarsByRole, ...deps.budget?.fundingTinybarsByRole },
  };

  const toCreate: ProvisionRole[] = [];
  const reused: ProvisionRole[] = [];
  const accounts: ProvisionedAccountMetadata[] = [];

  for (const role of PROVISION_ROLES) {
    const upper = role.toUpperCase();
    const existingId = envMap[`${upper}_ACCOUNT_ID`] || process.env[`${upper}_ACCOUNT_ID`];
    const existingKey = envMap[`${upper}_PRIVATE_KEY`] || process.env[`${upper}_PRIVATE_KEY`];

    if (
      isConfiguredEnvValue(existingId) &&
      /^\d+\.\d+\.\d+$/.test(existingId.trim()) &&
      isConfiguredEnvValue(existingKey) &&
      /^(0x)?[0-9a-fA-F]{64}$/.test(existingKey.trim())
    ) {
      const normalizedHex = (existingKey.trim().startsWith("0x") ? existingKey.trim() : `0x${existingKey.trim()}`) as `0x${string}`;
      const keyCheck = verifySdkAndViemEcdsaKey(normalizedHex);
      if (!keyCheck.matches) {
        throw new Error(`Existing ${upper}_PRIVATE_KEY is not a valid ECDSA secp256k1 key`);
      }
      reused.push(role);
      accounts.push({
        role,
        accountId: existingId.trim(),
        evmAddress: keyCheck.evmAddress,
        classification: "builder_controlled",
        fundingTinybars: "0",
        status: "reused",
        updatedAt: new Date().toISOString(),
      });
    } else {
      toCreate.push(role);
    }
  }

  const fundingTinybarsTotal = toCreate.reduce((s, r) => s + budget.fundingTinybarsByRole[r], 0n);
  const estimatedFeeTotalTinybars = BigInt(toCreate.length) * budget.estimatedFeePerCreateTinybars;
  const maxRequiredTotalTinybars = fundingTinybarsTotal + estimatedFeeTotalTinybars;

  if (maxRequiredTotalTinybars > budget.maxTotalBudgetTinybars) {
    throw new Error(
      `Provisioning budget exceeded: estimated ${formatTinybarsToHbar(maxRequiredTotalTinybars)} HBAR > max budget ${formatTinybarsToHbar(budget.maxTotalBudgetTinybars)} HBAR`,
    );
  }

  const getBal = deps.getOwnerBalanceTinybars ?? queryHederaBalanceTinybars;
  const ownerBalanceTinybars = await getBal(owner);
  const projectedOwnerRemainingTinybars = ownerBalanceTinybars - maxRequiredTotalTinybars;

  if (toCreate.length > 0 && projectedOwnerRemainingTinybars < budget.minOwnerReserveTinybars) {
    throw new Error(
      `Owner balance ${formatTinybarsToHbar(ownerBalanceTinybars)} HBAR insufficient: after ${formatTinybarsToHbar(maxRequiredTotalTinybars)} HBAR provisioning, remaining ${formatTinybarsToHbar(projectedOwnerRemainingTinybars)} HBAR would fall below min reserve ${formatTinybarsToHbar(budget.minOwnerReserveTinybars)} HBAR`,
    );
  }

  if (!execute) {
    for (const role of toCreate) {
      accounts.push({
        role,
        accountId: "pending_dry_run",
        evmAddress: "0x0000000000000000000000000000000000000000",
        classification: "builder_controlled",
        fundingTinybars: budget.fundingTinybarsByRole[role].toString(),
        status: "planned_create",
        updatedAt: new Date().toISOString(),
      });
    }
    return {
      dryRun: true,
      network,
      ownerAccountId: owner.accountId,
      ownerEvmAddress: ownerCheck.evmAddress,
      ownerBalanceTinybars,
      toCreate,
      reused,
      fundingTinybarsTotal,
      estimatedFeeTotalTinybars,
      maxRequiredTotalTinybars,
      maxBudgetTinybars: budget.maxTotalBudgetTinybars,
      minOwnerReserveTinybars: budget.minOwnerReserveTinybars,
      projectedOwnerRemainingTinybars,
      accounts,
    };
  }

  const creator = deps.createHederaEcdsaAccount ?? createHederaAccountOnTestnet;
  let runningRemainingBalance = ownerBalanceTinybars;

  for (const role of toCreate) {
    const fundingTinybars = budget.fundingTinybarsByRole[role];
    const spentSoFar = ownerBalanceTinybars - runningRemainingBalance;
    const projectedAfterNext = spentSoFar + fundingTinybars + budget.estimatedFeePerCreateTinybars;
    if (projectedAfterNext > budget.maxTotalBudgetTinybars) {
      throw new Error(
        `Provisioning halted before ${role}: cumulative spend (${formatTinybarsToHbar(projectedAfterNext)} HBAR) would exceed budget cap (${formatTinybarsToHbar(budget.maxTotalBudgetTinybars)} HBAR)`,
      );
    }
    if (runningRemainingBalance - fundingTinybars - budget.estimatedFeePerCreateTinybars < budget.minOwnerReserveTinybars) {
      throw new Error(`Provisioning halted before ${role}: owner reserve floor would be breached.`);
    }

    const generated = generateCompatibleEcdsaKey();
    const created = await creator({
      owner,
      role,
      newPrivateKey: generated.privateKeyHex,
      fundingTinybars,
    });

    // Re-query actual balance where supported so real EVM gas is counted against the cap
    runningRemainingBalance = await getBal(owner).catch(
      () => runningRemainingBalance - fundingTinybars - budget.estimatedFeePerCreateTinybars,
    );

    const upper = role.toUpperCase();
    // Save immediately per account so mid-run interruption never loses created account credentials
    upsertEnvVars(
      {
        [`${upper}_ACCOUNT_ID`]: created.accountId,
        [`${upper}_PRIVATE_KEY`]: generated.privateKeyHex,
      },
      { envPath, overwriteExisting: false },
    );

    const meta: ProvisionedAccountMetadata = {
      role,
      accountId: created.accountId,
      evmAddress: created.evmAddress,
      classification: "builder_controlled",
      fundingTinybars: fundingTinybars.toString(),
      txId: created.txId,
      status: "created",
      updatedAt: new Date().toISOString(),
    };
    accounts.push(meta);
    writeMetadataAtomic(metadataPath, [meta], network);
  }

  if (reused.length > 0) {
    writeMetadataAtomic(
      metadataPath,
      accounts.filter((a) => a.status === "reused"),
      network,
    );
  }

  return {
    dryRun: false,
    network,
    ownerAccountId: owner.accountId,
    ownerEvmAddress: ownerCheck.evmAddress,
    ownerBalanceTinybars,
    toCreate,
    reused,
    fundingTinybarsTotal,
    estimatedFeeTotalTinybars,
    maxRequiredTotalTinybars,
    maxBudgetTinybars: budget.maxTotalBudgetTinybars,
    minOwnerReserveTinybars: budget.minOwnerReserveTinybars,
    projectedOwnerRemainingTinybars,
    accounts,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const execute = args.includes("--execute") || process.env.PROVISION_EXECUTE === "1";
  const summary = await runProvisioning({ execute });

  console.log(`=== Common 2.0 Account Provisioning (${summary.dryRun ? "DRY RUN" : "EXECUTED"}) ===`);
  console.log(`network: hedera:${summary.network}`);
  console.log(`owner:   ${summary.ownerAccountId} (${summary.ownerEvmAddress})`);
  console.log(`owner balance:      ${formatTinybarsToHbar(summary.ownerBalanceTinybars)} HBAR`);
  console.log(`reused accounts:    ${summary.reused.length ? summary.reused.join(", ") : "none"}`);
  console.log(`to create:          ${summary.toCreate.length ? summary.toCreate.join(", ") : "none"}`);
  console.log(`funding total:      ${formatTinybarsToHbar(summary.fundingTinybarsTotal)} HBAR`);
  console.log(`est fees total:     ${formatTinybarsToHbar(summary.estimatedFeeTotalTinybars)} HBAR`);
  console.log(`max budget allowed: ${formatTinybarsToHbar(summary.maxBudgetTinybars)} HBAR`);
  console.log(`min owner reserve:  ${formatTinybarsToHbar(summary.minOwnerReserveTinybars)} HBAR`);
  console.log(`projected remaining:${formatTinybarsToHbar(summary.projectedOwnerRemainingTinybars)} HBAR`);

  for (const a of summary.accounts) {
    console.log(`  - ${a.role}: ${a.status} id=${a.accountId} evm=${a.evmAddress} class=${a.classification}${a.txId ? ` tx=${a.txId}` : ""}`);
  }

  if (summary.dryRun && summary.toCreate.length > 0) {
    console.log("\nDry run only — no Hedera accounts created. Re-run with `-- --execute` to provision.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error("Provisioning check failed:", err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
