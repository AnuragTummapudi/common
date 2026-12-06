# Verification

Everything below can be checked from a clean checkout. No private keys are needed for the local checks.

## 1. Contracts

```bash
cd contracts
forge test
```

Expected: **37 passed**. The suite covers membership, contributions, commit–reveal, settlement, advances, scoring, stake, slashing, allowlist, pause, and invariants.

Run one suite:

```bash
forge test --match-contract CommonPoolInvariants -vv
```

## 2. Services

```bash
cd services
npm install
npm run build
npm test
```

Expected: typecheck clean, **6 passed**.

## 3. Web

```bash
cd web
npm install
npm run build
npm run dev
```

Open `http://localhost:5173`. The dashboard runs in demo-data mode until `VITE_POOL_ADDRESS` and `VITE_HCS_TOPIC_ID` are set.

## 4. Score signature

Paste a score report into the verifier on `/score`. It checks EIP-712 against the issuer.

Or verify with viem:

```ts
import { verifyTypedData } from "viem";

const ok = await verifyTypedData({
  address: report.issuer,
  domain: { name: "CommonScore", version: "1", chainId: 296, verifyingContract: pool },
  types: { Score: [
    { name: "agent", type: "address" },
    { name: "score", type: "uint256" },
    { name: "limit", type: "uint256" },
    { name: "feeBps", type: "uint256" },
    { name: "updatedAt", type: "uint256" },
  ]},
  primaryType: "Score",
  message: {
    agent: report.agent,
    score: BigInt(report.score),
    limit: BigInt(report.limit),
    feeBps: BigInt(report.feeBps),
    updatedAt: BigInt(report.updatedAt),
  },
  signature: report.signature,
});
```

The buyer also checks that `report.issuer` is in `GET /issuers`.

## 5. HCS audit log

Open the topic on HashScan:

```
https://hashscan.io/testnet/topic/<HCS_TOPIC_ID>
```

Each message is JSON. Check that a `decision` message precedes the matching `contribution`, `commit`, `reveal`, `payout`, `advance`, or `repay`.

## 6. ENS records

Resolve the name and read the text records:

```bash
cast call <resolver> "text(bytes32,string)(string)" <node> "common.score"
```

Or open the name in the ENS app. The agent writes the records with `setText` through the permissioned resolver. See [ENS.md](ENS.md).

## 7. Committee

```bash
cd services
npm run committee
```

Expected: four steps, with the allowed transfer completing and the non-allowlisted transfer reverting with `TargetNotWhitelisted`. Record the hashes in [COMMITTEE.md](COMMITTEE.md).

## 8. Relayer

```bash
npm run relay -- <requestId> <amountTinybar> <agent> [notBeforeEpoch]
```

A second call with the same `requestId` is refused. A `notBefore` in the future is refused until the time lock elapses. Processed IDs are stored in `services/data/relayed.json` (gitignored).

## 9. Dashboard

- `/` — pool, members, auction, activity.
- `/agents` — directory and credit table.
- `/agents/atlas` — passport, position, credit line, ENS records, history.
- `/auction` — commit, reveal, settle.
- `/credit` — borrowing table and quote.
- `/committee` — governed account and policy.
- `/ledger` — revenue and cost.
- `/activity` — HCS log with filters.
- `/score` — API contract and signature verifier.
- `/how-it-works` — the thesis and the loop.

## What cannot be verified yet

- The Hedera testnet deployment, until funded accounts are available.
- An external score buyer, until one is onboarded.
- The Sepolia committee run, until a funded Sepolia account is available.
