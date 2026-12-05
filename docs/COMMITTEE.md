# The credit committee (ParticleCS / Bloxchain)

A credit union does not hand a borrower cash and hope. It imposes covenants. The committee is that covenant layer: a governed account on Sepolia where the agent, the risk engine, and the human share authority.

## Why this is not forced

- The pool decides **how much** credit exists.
- The score decides **the price**.
- The committee decides **whether this specific disbursement is allowed**.

That is exactly how a real credit committee works: three actors, one account, rules enforced on-chain.

## What the demo shows

| Step | Outcome |
|---|---|
| Transfer before policy | **Rejected** — no role, no allowlist |
| Allowlist the token + grant the two roles | configuration batches |
| Transfer to the allowlisted token | **Allowed** — inner record `COMPLETED` |
| Transfer to a non-allowlisted token | **Rejected** — `TargetNotWhitelisted` |

Both the allowed and the rejected action are enforced by the contract, not by a server.

## Setup

You need two funded Sepolia wallets (owner and broadcaster), a recovery address, and two ERC-20 tokens on Sepolia: the one the committee may pay, and a second one used to demonstrate a rejection.

```bash
cd services
# fill BLOXCHAIN_* in .env
npm run committee
```

The script:

1. Mints a `BasicAccount` through the official `BasicFactory` if `BLOXCHAIN_ACCOUNT_ADDRESS` is unset.
2. Attempts a governed transfer before any policy exists — it reverts.
3. Allowlists the token and grants `SIGN_META_REQUEST_AND_APPROVE` to the owner and `EXECUTE_META_REQUEST_AND_APPROVE` to the broadcaster.
4. Runs the same transfer — it reaches `COMPLETED`.
5. Attempts a transfer to a non-allowlisted token — it reverts.

## How it connects to Common

The committee is the **risk committee** for advances:

- The agent requests an advance.
- The committee approves under the cap.
- Above the cap, the request waits for the human role (review-before-settle).
- The approved disbursement is the signal a relayer uses to call `requestAdvance` on the Hedera pool.

The Hedera pool remains the source of capital. The committee is the policy layer that decides whether a specific borrower may draw.

## Honest boundary

- The committee lives on Sepolia; the pool lives on Hedera. The relayer is a trusted bridge in the MVP.
- The demo uses test ERC-20s, not real USDC.
- The time lock is one day on a `BasicAccount`; the demo uses the one-signature path so it is not held by the lock.

## Submission requirements

- Public repo with setup, architecture, and explorer links.
- 2–4 minute video showing **both** an allowed and a rejected action.
- Root-level `FEEDBACK.md`.
- Complete the Bloxchain Builder Feedback Form and note it in the submission.

## Idempotency

The role batch is not idempotent: re-running it reverts `ResourceAlreadyExists`. Run `npm run committee` once per account, or read the grants first and change them with a removal + addition in one batch. The script mints a new account only when `BLOXCHAIN_ACCOUNT_ADDRESS` is unset.

## Relayer request IDs and timelock

The relayer is the only bridge between the committee and the Hedera pool. It is idempotent and time-locked:

```bash
npm run relay -- <requestId> <amountTinybar> <agent> [notBeforeEpoch]
```

- `requestId` is the committee approval's transaction hash (or any unique ID). A second call with the same ID is refused.
- `notBeforeEpoch` refuses to relay before the committee's time lock has elapsed.
- Processed IDs are stored in `services/data/relayed.json` (gitignored).

This closes the replay gap in the MVP. A production relayer would also verify the committee event on-chain before submitting.
