import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { privateKeyToAccount } from "viem/accounts";
import { signScore, DEFAULT_SCORE_TTL_SECONDS } from "../src/lib/score.js";
import { assertPublicEndpointUrl, buildEnsV2AgentRecords } from "../src/lib/ensv2.js";
import { discoverBureauViaEns } from "../src/discover-ens.js";
import { executeRelayedAdvance, type RelayedApprovalRequest } from "../src/relayer.js";
import { runProvisioning } from "../src/provision.js";
import { DurableStore } from "../src/lib/store.js";
import { flushLedgerOutbox } from "../src/lib/ledger.js";

const TEST_OWNER_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as const;
const TEST_AGENT_KEY = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" as const;
const TEST_SCORE_KEY = "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6" as const;

test("Phase 5: ENSv2 public URL enforcement rejects localhost and non-HTTPS", () => {
  assert.throws(() => assertPublicEndpointUrl("http://localhost:4024"), /Refusing non-public/);
  assert.throws(() => assertPublicEndpointUrl("https://127.0.0.1:4024"), /Refusing non-public/);
  assert.throws(() => assertPublicEndpointUrl("http://example.com"), /Refusing non-public/);
  assert.equal(
    assertPublicEndpointUrl("https://ana-coleman-specially-composer.trycloudflare.com/"),
    "https://ana-coleman-specially-composer.trycloudflare.com",
  );
});

test("Phase 5: ENSv2 metadata splits service ownership from bureau credit records", () => {
  const built = buildEnsV2AgentRecords({
    agentName: "atlas",
    displayName: "Atlas",
    description: "Liquidity provider agent",
    strategy: "conservative",
    hederaAccountId: "0.0.11764501",
    hederaEvmAddress: "0x1111111111111111111111111111111111111111",
    serviceUrl: "https://ana-coleman-specially-composer.trycloudflare.com/atlas",
    bureauUrl: "https://ana-coleman-specially-composer.trycloudflare.com/",
    bureauIssuer: "0x75fD2009024661f1Cc25A689024247775387eBD4",
    creditScore: 812,
    updatedAt: 1796573000,
    riskClassification: "low",
    recommendedLimitTinybars: "50000000",
  });

  assert.equal(built.serviceRecords["hedera.network"], "hedera:testnet");
  assert.equal(built.serviceRecords["hedera.account"], "0.0.11764501");
  assert.equal(built.creditRecords["common.bureau.url"], "https://ana-coleman-specially-composer.trycloudflare.com");
  assert.equal(built.creditRecords["common.credit.score"], "812");
  assert.equal("common.credit.score" in built.serviceRecords, false);
  assert.equal("hedera.account" in built.creditRecords, false);
});

test("Phase 5: pure ENSv2 bureau discovery resolves records, checks 402 & verifies EIP-712 report", async () => {
  const prevPool = process.env.POOL_ADDRESS;
  process.env.POOL_ADDRESS = "0x1111111111111111111111111111111111111111";
  try {
    const bureauSigner = privateKeyToAccount(TEST_SCORE_KEY);
    const agentAddr = privateKeyToAccount(TEST_AGENT_KEY).address;
    const nowSec = Math.floor(Date.now() / 1000);
    const signed = await signScore(
      {
        agent: agentAddr,
        score: "790",
        limit: "50000000",
        feeBps: "150",
        contributed: "100000",
        received: "50000",
        repayments: "1",
        updatedAt: String(nowSec),
        ttlSeconds: DEFAULT_SCORE_TTL_SECONDS,
      },
      TEST_SCORE_KEY,
    );

    const bureauUrl = "https://bureau-example.trycloudflare.com";
    const resolverAddr = "0x124D77AD682635b7ad57ECb2524BA6D1b6f24Fd9" as const;
    const records: Record<string, string> = {
      "common.bureau.url": bureauUrl,
      "common.bureau.issuer": bureauSigner.address,
      "hedera.account": "0.0.11764504",
      "hedera.network": "hedera:testnet",
    };

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === `${bureauUrl}/issuers`) {
        return new Response(JSON.stringify({ issuers: [bureauSigner.address] }), { status: 200 });
      }
      if (url.startsWith(`${bureauUrl}/score`)) {
        return new Response(JSON.stringify({ error: "Payment Required" }), { status: 402 });
      }
      return new Response("Not Found", { status: 404 });
    };

    const res = await discoverBureauViaEns("score.commoncredit.eth", {
      targetAgentAddress: agentAddr,
      resolveTextFn: async (_fqdn, key) => ({ value: records[key] ?? null, resolver: resolverAddr }),
      fetchFn: mockFetch,
      paidFetch: async () =>
        new Response(
          JSON.stringify({
            agent: agentAddr,
            score: "790",
            limit: "50000000",
            feeBps: "150",
            contributed: "100000",
            received: "50000",
            updatedAt: String(nowSec),
            ttlSeconds: DEFAULT_SCORE_TTL_SECONDS,
            issuer: signed.issuer,
            signature: signed.signature,
          }),
          { status: 200 },
        ),
    });

    assert.equal(res.resolverAddress, resolverAddr);
    assert.equal(res.bureauUrl, bureauUrl);
    assert.equal(res.issuersEndpointOk, true);
    assert.equal(res.httpChallengeStatus, 402);
    assert.equal(res.signatureValid, true);
    assert.equal(res.fresh, true);

    await assert.rejects(
      () =>
        discoverBureauViaEns("score.commoncredit.eth", {
          targetAgentAddress: agentAddr,
          resolveTextFn: async (_fqdn, key) => ({
            value: key === "common.bureau.url" ? "http://localhost:4024" : records[key] ?? null,
            resolver: resolverAddr,
          }),
          fetchFn: mockFetch,
        }),
      /Refusing non-public/,
    );
  } finally {
    if (prevPool === undefined) delete process.env.POOL_ADDRESS;
    else process.env.POOL_ADDRESS = prevPool;
  }
});

test("Phase 5: provisioning enforces cumulative mid-loop budget cap on unexpected fee burn", async () => {
  const dir = mkdtempSync(join(tmpdir(), "common-prov-"));
  const envPath = join(dir, ".env");
  const metaPath = join(dir, "accounts.json");
  writeFileSync(envPath, "HEDERA_NETWORK=testnet\n");

  const roles = ["ATLAS", "ECHO", "NOVA", "SCORE", "BUYER"];
  const savedEnv: Record<string, string | undefined> = {};
  for (const r of roles) {
    savedEnv[`${r}_ACCOUNT_ID`] = process.env[`${r}_ACCOUNT_ID`];
    savedEnv[`${r}_PRIVATE_KEY`] = process.env[`${r}_PRIVATE_KEY`];
    delete process.env[`${r}_ACCOUNT_ID`];
    delete process.env[`${r}_PRIVATE_KEY`];
  }

  let currentBal = 20_00000000n; // 20 HBAR
  let creates = 0;

  try {
    await assert.rejects(
      () =>
        runProvisioning({
          envPath,
          metadataPath: metaPath,
          execute: true,
          network: "testnet",
          owner: { accountId: "0.0.6913447", privateKey: TEST_OWNER_KEY },
          budget: {
            maxTotalBudgetTinybars: 8_00000000n,
            minOwnerReserveTinybars: 12_00000000n,
            estimatedFeePerCreateTinybars: 20000000n, // 0.2 HBAR estimated
            fundingTinybarsByRole: {
              atlas: 1_00000000n,
              echo: 1_00000000n,
              nova: 1_00000000n,
              score: 1_00000000n,
              buyer: 1_00000000n,
            },
          },
          getOwnerBalanceTinybars: async () => currentBal,
          createHederaEcdsaAccount: async ({ role, newPrivateKey }) => {
            creates += 1;
            // Actual cost drains 4.5 HBAR each time (unexpectedly huge fee)
            currentBal -= 4_50000000n;
            const addr = privateKeyToAccount(newPrivateKey).address;
            return { accountId: `0.0.99000${creates}`, txId: `tx-${role}`, evmAddress: addr };
          },
        }),
      /halted before|budget exceeded|below min reserve/i,
    );
    assert.ok(creates >= 1 && creates < 5, `expected early halt after >=1 and before 5 creates, got ${creates}`);
  } finally {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Phase 5: Sepolia->Hedera relayer rejects invalid/expired/mismatched/replayed approvals", async () => {
  const dir = mkdtempSync(join(tmpdir(), "common-relay-"));
  const storePath = join(dir, "relayed.json");
  const testEnv: Record<string, string> = {
    ATLAS_ACCOUNT_ID: "0.0.1001",
    ATLAS_PRIVATE_KEY: TEST_AGENT_KEY,
    ECHO_ACCOUNT_ID: "0.0.1002",
    ECHO_PRIVATE_KEY: TEST_SCORE_KEY,
    NOVA_ACCOUNT_ID: "0.0.1003",
    NOVA_PRIVATE_KEY: TEST_OWNER_KEY,
  };
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(testEnv)) {
    saved[k] = process.env[k];
    process.env[k] = v;
  }
  const atlasAddr = privateKeyToAccount(TEST_AGENT_KEY).address;
  const governedAccount = "0x2222222222222222222222222222222222222222" as const;

  const baseReq = (overrides: Partial<RelayedApprovalRequest> = {}): RelayedApprovalRequest => ({
    requestId: "req-1",
    sourceChainId: 11155111,
    governedAccount,
    action: "requestAdvance",
    borrowerAgent: "atlas",
    recipient: atlasAddr,
    amountTinybars: "1000000",
    notBeforeEpoch: 1000,
    expiresAtEpoch: 2000,
    committeeInnerStatus: "COMPLETED",
    committeeTxHash: "0xabc",
    ...overrides,
  });

  try {
    const wrongChain = await executeRelayedAdvance(baseReq({ sourceChainId: 1 }), {
      storePath,
      expectedGovernedAccount: governedAccount,
      nowEpoch: 1500,
    });
    assert.equal(wrongChain.executed, false);
    assert.match(wrongChain.reason ?? "", /source chain/i);

    const rejected = await executeRelayedAdvance(baseReq({ committeeInnerStatus: "REJECTED" }), {
      storePath,
      expectedGovernedAccount: governedAccount,
      nowEpoch: 1500,
    });
    assert.equal(rejected.executed, false);
    assert.match(rejected.reason ?? "", /REJECTED/);

    const locked = await executeRelayedAdvance(baseReq({ notBeforeEpoch: 1600 }), {
      storePath,
      expectedGovernedAccount: governedAccount,
      nowEpoch: 1500,
    });
    assert.equal(locked.executed, false);
    assert.match(locked.reason ?? "", /Timelock/i);

    const expired = await executeRelayedAdvance(baseReq({ expiresAtEpoch: 1400 }), {
      storePath,
      expectedGovernedAccount: governedAccount,
      nowEpoch: 1500,
    });
    assert.equal(expired.executed, false);
    assert.match(expired.reason ?? "", /expired/i);

    const badRecipient = await executeRelayedAdvance(
      baseReq({ recipient: "0x3333333333333333333333333333333333333333" }),
      { storePath, expectedGovernedAccount: governedAccount, nowEpoch: 1500 },
    );
    assert.equal(badRecipient.executed, false);
    assert.match(badRecipient.reason ?? "", /Recipient/i);

    let submitCount = 0;
    const ok = await executeRelayedAdvance(baseReq(), {
      storePath,
      expectedGovernedAccount: governedAccount,
      nowEpoch: 1500,
      submitAdvance: async () => {
        submitCount += 1;
        return { status: "success", hash: "0xhedera123" };
      },
    });
    assert.equal(ok.executed, true);
    assert.equal(ok.txHash, "0xhedera123");
    assert.equal(submitCount, 1);

    const replay = await executeRelayedAdvance(baseReq(), {
      storePath,
      expectedGovernedAccount: governedAccount,
      nowEpoch: 1501,
      submitAdvance: async () => {
        submitCount += 1;
        return { status: "success", hash: "0xshouldnotrun" };
      },
    });
    assert.equal(replay.executed, false);
    assert.match(replay.reason ?? "", /Replay blocked/);
    assert.equal(submitCount, 1);

    const savedStore = JSON.parse(readFileSync(storePath, "utf8")) as Record<string, unknown>;
    assert.ok(savedStore["req-1"]);
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Phase 5: HCS outbox flush leaves entries pending without fake sequences on gRPC failure", async () => {
  const dir = mkdtempSync(join(tmpdir(), "common-flush-"));
  const store = new DurableStore(join(dir, "state.json"));
  try {
    await store.enqueueLedgerEntry({
      schemaVersion: "2.0",
      eventId: "evt-test-1",
      agent: "atlas",
      network: "hedera:testnet",
      asset: "HBAR",
      unit: "tinybar",
      amountTinybars: "1000",
      classification: "audit_event",
      confirmationStatus: "confirmed",
      hcsStatus: "pending",
      hcsAttempts: 0,
      memo: "test flush",
      ts: Date.now(),
    });
    const flushed = await flushLedgerOutbox("0.0.6913447", TEST_OWNER_KEY, undefined, {
      store,
      publisher: {
        publish: async () => {
          throw new Error("DEADLINE_EXCEEDED: 50211 blocked by proxy");
        },
      },
    });
    assert.equal(flushed, 0);
    const pending = store.getPendingLedgerOutbox();
    assert.equal(pending.length, 1);
    assert.equal(pending[0].hcsStatus, "failed");
    assert.equal(pending[0].hcsReceiptStatus, undefined);
    assert.match(pending[0].hcsError ?? "", /50211/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
