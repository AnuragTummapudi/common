# Evidence

This page lists what can be checked today and what is filled after a funded testnet run. It is deliberately conservative: no link is claimed before it exists.

## Test evidence

| Check | Command | Result |
|---|---|---|
| Contract unit, fuzz, invariants | `cd contracts && forge test` | **37 passed** |
| Service decision engine | `cd services && npm test` | **6 passed** |
| Services typecheck | `npm --workspace services run build` | clean |
| Web production build | `npm --workspace web run build` | clean |
| Dashboard routes | `npm --workspace web run dev` | 11 routes, zero console errors |

The contract suite includes:

- `testFuzz_discount_stays_in_pot`
- `testFuzz_score_is_bounded`
- `invariant_stakes_solvent`
- `invariant_score_bounded`
- `invariant_pot_backed`

## Demo evidence

Run the local demo:

```bash
cd services
npm run demo
```

Expected output:

```
[join] atlas tx=…
[join] echo tx=…
[join] nova tx=…
[contribute] atlas …
[commit] atlas 4800 bps tx=…
[commit] echo 2400 bps tx=…
[commit] nova 5000 bps tx=…
[reveal] atlas 4800 bps tx=…
[reveal] echo 2400 bps tx=…
[reveal] nova 5000 bps tx=…
[settle] winner=nova discount=50% payout=…
[advance] atlas …
[repay] atlas …
```

Each line is written to HCS and linked to HashScan when the environment is configured.

## On-chain evidence

Fill this table after `npm run deploy`:

| Item | Network | Link |
|---|---|---|
| `CommonPool` | Hedera testnet | `https://hashscan.io/testnet/contract/0x…` |
| HCS audit topic | Hedera testnet | `https://hashscan.io/testnet/topic/0.0.…` |
| First contribution | Hedera testnet | `https://hashscan.io/testnet/transaction/…` |
| Auction close | Hedera testnet | `https://hashscan.io/testnet/transaction/…` |
| Advance | Hedera testnet | `https://hashscan.io/testnet/transaction/…` |
| Repayment | Hedera testnet | `https://hashscan.io/testnet/transaction/…` |
| Score sale | Hedera testnet | `https://hashscan.io/testnet/transaction/…` |
| ENS resolver | Sepolia | `https://sepolia.etherscan.io/address/0x…` |
| Bloxchain account | Sepolia | `https://sepolia.etherscan.io/address/0x…` |

## HCS messages

Every message is JSON with a `type`:

| Type | When | Fields |
|---|---|---|
| `decision` | before an agent acts | `agent`, `action`, `reasoning`, `inputs` |
| `contribution` | after a payment | `agent`, `amountTinybar`, `tx` |
| `commit` | during commit | `agent`, `discountBps`, `tx` |
| `reveal` | during reveal | `agent`, `discountBps`, `tx` |
| `payout` | after settlement | `agent`, `amountTinybar`, `tx` |
| `advance` | after borrowing | `agent`, `amountTinybar`, `tx` |
| `repay` | after repayment | `agent`, `amountTinybar`, `tx` |
| `revenue` | after a score sale | `agent`, `amountTinybar`, `memo` |
| `cost` | after a paid API call | `agent`, `amountTinybar`, `memo` |

## Committee evidence

`npm run committee` runs the Bloxchain demo on Sepolia:

1. Transfer before policy → rejected.
2. Allowlist the token and grant roles → configuration batches.
3. Transfer to the allowlisted token → allowed.
4. Transfer to a non-allowlisted token → rejected with `TargetNotWhitelisted`.

Record the four transaction hashes in `docs/COMMITTEE.md` after the run.

## ENS records

The agent writes these keys to `atlas.common.eth`, `echo.common.eth`, and `nova.common.eth`:

| Key | Example |
|---|---|
| `agent-context` | `Common credit union member` |
| `agent-endpoint[web]` | `https://atlas.common.eth` |
| `common.score` | `610` |
| `common.contributed` | `0.0310` |
| `common.received` | `0.0000` |
| `common.model` | `reasoning` |

Verify with the ENS app or `cast` against the resolver.

## What is not claimed

- No mainnet deployment.
- No organic external buyer yet. The score API is ready; the first external payment is the remaining operational step.
- No audited contracts. The code is a hackathon prototype.
