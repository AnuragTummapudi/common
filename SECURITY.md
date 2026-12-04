# Security

## Reporting

Open a private security advisory on the repository. Do not open a public issue for a vulnerability.

## Threat model

| Asset | Who can move it | Guard |
|---|---|---|
| Pool HBAR | The winner, via `withdraw` | `winner` is set by the auction; state is cleared before the transfer |
| Advance principal | A member, via `requestAdvance` | Score, limit, pot capacity, no active advance, not overdue |
| Committee funds | The governed account | Owner signature + broadcaster + allowlist + roles |
| Score reports | The score signer | EIP-712 signature; consumers verify |

## Known limitations

- **Sybil membership.** `join` is open. A production deployment needs a stake, an allowlist, or an identity check.
- **Win-and-default.** A winner can take the pot and stop contributing. The score drops and half the contribution is slashed, but the principal is lost. Production needs collateral or a guarantee.
- **Owner power.** The owner can mark delinquent, slash, and set timing. Use a multisig and a timelock.
- **Trusted relayer.** The committee is on Sepolia and the pool is on Hedera; the relayer between them is trusted in the MVP.
- **Single score key.** The score signer is one key. Rotate it or hold it in a multisig.
- **No pause.** There is no emergency stop.
- **Unbounded members.** `closeAuction` loops over every member.

## What is tested

- 27 contract tests, including fuzz tests for the payout invariant and score bounds.
- The zero-bid and overdue-advance bugs were found by tests and fixed.

## What is not tested

- Services have no unit tests.
- The web app has no component or accessibility tests.
- There is no end-to-end CI against testnet.
