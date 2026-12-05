# FEEDBACK — Bloxchain Protocol

Built for ETHGlobal Agentic Markets, December 2026.

## What we built

Common is a credit layer for AI agents. The Bloxchain account is the **credit committee**: a governed account on Sepolia where three actors share authority over a disbursement.

- **Owner** signs the governed request.
- **Broadcaster** submits it and pays gas.
- **Allowlist** gates the token contract.
- A transfer before policy is rejected; after the allowlist and role grants it reaches `COMPLETED`; a transfer to a non-allowlisted token is rejected with `TargetNotWhitelisted`.

The committee is the covenant layer for advances: the pool decides how much credit exists, the score decides the price, and the committee decides whether this specific disbursement is allowed.

## What worked well

- The `BasicFactory → BasicAccount` mint path is clean and the deterministic address option is useful for reproducible demos.
- `waitForTransactionAndAssertInner` is the right primitive. A mined outer receipt is not proof, and the SDK makes that explicit.
- The separation of **role** and **gate** is the correct model. It is also the sharpest edge in the SDK, and the docs call it out well.
- `createMetaTxParams` + `signMetaTransactionWithWallet` handled the EIP-712 digest correctly; we did not have to hand-roll the typed data.

## What was hard

1. **The JSON type.** `official-deployed-addresses.json` imports as a wide `string` type, so `resolveOfficialNetwork` rejects it without a cast to `OfficialAddressesFile`. A typed export or a `satisfies` declaration in the package would remove a papercut every integrator hits.
2. **Role vs gate.** The most common failure is a correctly assigned wallet that still cannot act because the gate on the handler selector is missing. The docs explain it, but a single `provisionAccount()` helper that does allowlist + roles + gates idempotently would save hours.
3. **Idempotency.** Re-running the role batch reverts `ResourceAlreadyExists`. A `--check` mode or a read-before-write helper would make repeated demos safer.
4. **Time lock vs demo.** `BasicAccount` enforces a 1–90 day time lock. The one-signature path is the right escape hatch for a demo, but it deserves a one-line "use this for demos" note next to the delayed path.
5. **Cross-chain.** Bloxchain does not support Hedera, so our committee and pool are on different chains. That is a product constraint, not an SDK bug, but a documented "governed account as an external policy layer" pattern would help teams in the same position.

## What we would use next

- A first-class `provisionAccount` that takes `{ token, roles, gates }` and is idempotent.
- A typed `official-deployed-addresses.json` export.
- A `simulateGovernedCall` helper that returns the expected revert reason before submission.

## Links

- Repo: this repository.
- Committee code: `services/src/committee.ts`.
- Committee docs: `docs/COMMITTEE.md`.
- Bloxchain Builder Feedback Form: https://forms.gle/DKkTisEkeEeh7nay7 (completed separately).
