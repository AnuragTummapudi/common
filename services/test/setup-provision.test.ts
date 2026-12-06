import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateCompatibleEcdsaKey, runProvisioning } from "../src/provision.js";
import { inspectAndPrepareSetup } from "../src/setup.js";
import { loadAiProviderConfig } from "../src/lib/config.js";
import { parseEnvContent, upsertEnvVars } from "../src/lib/env-file.js";
import { runAiProviderCheck } from "../src/ai-check.js";
import { loadExistingDeployment, writeDeploymentAtomic } from "../src/deploy.js";
import { verifyExternalTransaction } from "../src/verify-external.js";

function makeTempWorkspace() {
  const dir = mkdtempSync(join(tmpdir(), "common-p4-"));
  writeFileSync(join(dir, ".gitignore"), ".env\nservices/data/\n", "utf8");
  writeFileSync(
    join(dir, ".env.example"),
    "HEDERA_NETWORK=testnet\nOWNER_ACCOUNT_ID=0.0.xxxxx\nOWNER_PRIVATE_KEY=0x...\nATLAS_ACCOUNT_ID=0.0.xxxxx\nATLAS_PRIVATE_KEY=0x...\n",
    "utf8",
  );
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test("setup creates .env from template, enforces 0600, preserves configured values, and verifies .gitignore", () => {
  const { dir, cleanup } = makeTempWorkspace();
  const backup = { ...process.env };
  try {
    delete process.env.OWNER_ACCOUNT_ID;
    delete process.env.OWNER_PRIVATE_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;

    const envPath = join(dir, ".env");
    const templatePath = join(dir, ".env.example");

    const dry = inspectAndPrepareSetup({ write: false, envPath, templatePath, rootDir: dir });
    assert.equal(dry.envExists, false);
    assert.equal(dry.gitignoreOk, true);

    const created = inspectAndPrepareSetup({ write: true, envPath, templatePath, rootDir: dir });
    assert.equal(created.envCreated, true);
    assert.equal(created.permissionsRestricted, true);
    assert.equal(statSync(envPath).mode & 0o077, 0);

    // Populate owner and ensure subsequent setup/upsert preserves existing values
    upsertEnvVars({ OWNER_ACCOUNT_ID: "0.0.7777", ATLAS_ACCOUNT_ID: "0.0.8888" }, { envPath });
    upsertEnvVars({ OWNER_ACCOUNT_ID: "0.0.9999" }, { envPath, overwriteExisting: false });
    const parsed = parseEnvContent(readFileSync(envPath, "utf8"));
    assert.equal(parsed.OWNER_ACCOUNT_ID, "0.0.7777");
    assert.equal(parsed.ATLAS_ACCOUNT_ID, "0.0.8888");
  } finally {
    process.env = backup;
    cleanup();
  }
});

test("AI provider config ignores unrelated coding-agent tokens and ai:check validates structured output", async () => {
  const backup = { ...process.env };
  try {
    delete process.env.GROQ_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.AI_PROVIDER;
    process.env.ANTHROPIC_AUTH_TOKEN = "coding-agent-token-should-be-ignored";
    process.env.AI_GATEWAY_API_KEY = "unrelated-gateway-token";

    const cfg = loadAiProviderConfig();
    assert.equal(cfg.provider, "none");

    const blocked = await runAiProviderCheck({ providerConfig: cfg });
    assert.equal(blocked.status, "BLOCKED");

    const now = Math.floor(Date.now() / 1000);
    const valid = await runAiProviderCheck({
      providerConfig: { provider: "gemini", apiKey: "test-key", model: "gemini-2.5-flash" },
      adapter: {
        propose: async () => ({
          rawText: JSON.stringify({
            decisionId: "check-1",
            action: "BORROW",
            amountTinybars: "250000",
            targetId: "smoke-opp-1",
            expectedBenefitTinybars: "1200000",
            riskClassification: "low",
            justification: "Shortfall borrow justified by confirmed margin.",
            expiresAt: now + 300,
            inputRefs: ["smoke-opp-1"],
          }),
          provider: "gemini",
          model: "gemini-2.5-flash",
        }),
      },
    });
    assert.equal(valid.status, "PASS");
    assert.equal(valid.proposedAction, "BORROW");
  } finally {
    process.env = backup;
  }
});

test("provisioning is idempotent, enforces budget/reserve/testnet caps, and preserves existing keys", async () => {
  const { dir, cleanup } = makeTempWorkspace();
  const backup = { ...process.env };
  try {
    for (const r of ["ATLAS", "ECHO", "NOVA", "SCORE", "BUYER"]) {
      delete process.env[`${r}_ACCOUNT_ID`];
      delete process.env[`${r}_PRIVATE_KEY`];
    }

    const envPath = join(dir, ".env");
    const metadataPath = join(dir, "provisioned.json");
    const ownerKeys = generateCompatibleEcdsaKey();
    const preExistingAtlas = generateCompatibleEcdsaKey();
    upsertEnvVars(
      {
        OWNER_ACCOUNT_ID: "0.0.100",
        OWNER_PRIVATE_KEY: ownerKeys.privateKeyHex,
        ATLAS_ACCOUNT_ID: "0.0.101",
        ATLAS_PRIVATE_KEY: preExistingAtlas.privateKeyHex,
      },
      { envPath },
    );

    // 1. Refuse mainnet
    await assert.rejects(
      () =>
        runProvisioning({
          network: "mainnet",
          envPath,
          metadataPath,
          owner: { accountId: "0.0.100", privateKey: ownerKeys.privateKeyHex },
          getOwnerBalanceTinybars: async () => 5_000_000_000n,
        }),
      /testnet-only/,
    );

    // 2. Enforce budget limit (4 remaining * (1 + 0.25) = 5 HBAR > 3 HBAR cap)
    await assert.rejects(
      () =>
        runProvisioning({
          envPath,
          metadataPath,
          owner: { accountId: "0.0.100", privateKey: ownerKeys.privateKeyHex },
          budget: { maxTotalBudgetTinybars: 300_000_000n },
          getOwnerBalanceTinybars: async () => 5_000_000_000n,
        }),
      /budget exceeded/,
    );

    // 3. Enforce min owner reserve (owner has 14 HBAR, cost 5 HBAR -> remaining 9 HBAR < 12 HBAR reserve)
    await assert.rejects(
      () =>
        runProvisioning({
          envPath,
          metadataPath,
          owner: { accountId: "0.0.100", privateKey: ownerKeys.privateKeyHex },
          getOwnerBalanceTinybars: async () => 1_400_000_000n,
        }),
      /min reserve/,
    );

    // 4. Dry-run creates 0 accounts
    let createdCount = 0;
    const dry = await runProvisioning({
      execute: false,
      envPath,
      metadataPath,
      owner: { accountId: "0.0.100", privateKey: ownerKeys.privateKeyHex },
      getOwnerBalanceTinybars: async () => 2_500_000_000n,
      createHederaEcdsaAccount: async () => {
        createdCount += 1;
        return { accountId: "0.0.999", txId: "tx", evmAddress: "0x1111111111111111111111111111111111111111" };
      },
    });
    assert.equal(dry.dryRun, true);
    assert.deepEqual(dry.reused, ["atlas"]);
    assert.deepEqual(dry.toCreate, ["echo", "nova", "score", "buyer"]);
    assert.equal(createdCount, 0);

    // 5. Execute provisions ONLY the 4 missing roles and preserves existing ATLAS
    let nextNum = 200;
    const executed = await runProvisioning({
      execute: true,
      envPath,
      metadataPath,
      owner: { accountId: "0.0.100", privateKey: ownerKeys.privateKeyHex },
      getOwnerBalanceTinybars: async () => 2_500_000_000n,
      createHederaEcdsaAccount: async ({ role, newPrivateKey }) => {
        createdCount += 1;
        nextNum += 1;
        return {
          accountId: `0.0.${nextNum}`,
          txId: `0.0.100@1765000000.${nextNum}`,
          evmAddress: ownerKeys.evmAddress,
        };
      },
    });
    assert.equal(createdCount, 4);
    assert.equal(executed.toCreate.length, 4);
    const savedEnv = parseEnvContent(readFileSync(envPath, "utf8"));
    assert.equal(savedEnv.ATLAS_ACCOUNT_ID, "0.0.101");
    assert.equal(savedEnv.ATLAS_PRIVATE_KEY, preExistingAtlas.privateKeyHex);
    assert.equal(savedEnv.ECHO_ACCOUNT_ID, "0.0.201");
    assert.equal(savedEnv.BUYER_ACCOUNT_ID, "0.0.204");

    // 6. Re-running provisioning is strictly idempotent (creates 0 accounts)
    const rerun = await runProvisioning({
      execute: true,
      envPath,
      metadataPath,
      owner: { accountId: "0.0.100", privateKey: ownerKeys.privateKeyHex },
      getOwnerBalanceTinybars: async () => 2_000_000_000n,
      createHederaEcdsaAccount: async () => {
        createdCount += 1;
        throw new Error("Should not create duplicate accounts");
      },
    });
    assert.equal(createdCount, 4);
    assert.equal(rerun.reused.length, 5);
    assert.equal(rerun.toCreate.length, 0);
  } finally {
    process.env = backup;
    cleanup();
  }
});

test("deployment metadata recovery and external verification reject builder identities", async () => {
  const { dir, cleanup } = makeTempWorkspace();
  try {
    const depFile = join(dir, "deployments.json");
    writeDeploymentAtomic(
      {
        network: "hedera:testnet",
        chainId: 296,
        contractName: "CommonPool",
        address: "0x1234567890123456789012345678901234567890",
        txHash: ("0x" + "aa".repeat(32)) as `0x${string}`,
        blockNumber: "100",
        deployer: "0x2222222222222222222222222222222222222222",
        constructorArgs: ["0x000000000000000000000000000000000000016b"],
        schedulerFundingTinybars: "500000000",
        abiVersion: "2.0.0",
        deployedAt: "2026-12-06T00:00:00.000Z",
      },
      depFile,
    );
    const loaded = loadExistingDeployment(depFile);
    assert.equal(loaded?.address, "0x1234567890123456789012345678901234567890");

    const builderCheck = await verifyExternalTransaction("0.0.1001", "0.0.1001@1.1", {
      builderIdentities: new Set(["0.0.1001"]),
      recipientAccountId: "0.0.4242",
    });
    assert.equal(builderCheck.verified, false);
    assert.match(builderCheck.reason ?? "", /builder identities/);
  } finally {
    cleanup();
  }
});
