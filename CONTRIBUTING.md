# Contributing

## Setup

```bash
# contracts
cd contracts
forge install foundry-rs/forge-std
forge test

# services
cd ../services
npm install
npx tsc -p tsconfig.json --noEmit

# web
cd ../web
npm install
npm run build
```

Copy `.env.example` to `.env` and fill it in. Never commit `.env`.

## Before you open a PR

- `cd contracts && forge test` passes.
- `cd services && npx tsc -p tsconfig.json --noEmit` passes.
- `cd web && npm run build` passes.
- No secrets, no `node_modules`, no `dist`, no `out`, no `cache`.

## Commit style

Conventional Commits, imperative, scoped:

```
feat(contracts): add overdue penalty to the credit score
fix(contracts): treat a zero-discount bid as a valid bid
feat(services): sell signed scores over x402
docs: add the technical review and stress test
```

Keep commits small and explain the *why* in the body when it is not obvious.

## Code style

- Solidity: 4 spaces, 100 columns, NatSpec on public functions.
- TypeScript: strict mode, no `any` unless the SDK forces it.
- React: function components, no class components.
- CSS: one stylesheet, tokens at the top.

## Security

Read `SECURITY.md` before changing the pool, the score signer, or the committee. Changes to access control, transfers, or the auction need a test that proves the failure path.
