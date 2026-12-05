# ENS setup (Sepolia, ENSv2)

The ENS prize requires ENSv2 on mainnet or Sepolia, a live demo, and no hard-coded values. The dashboard resolves names live through the Sepolia Universal Resolver.

## 1. Register the parent

1. Go to <https://sepolia.app.ens.domains>.
2. Connect a Sepolia wallet.
3. Register `common.eth` (or a name you own).
4. Note the resolver address shown in the name's details.

## 2. Create the three subnames

Create:

- `atlas.common.eth`
- `echo.common.eth`
- `nova.common.eth`

Use **resolver records** (the simplest ENSv2 path): set the parent's resolver, then write records for the full subnames. No subregistry or subname token is required.

## 3. Set text records

For each subname, set:

| Key | Example | Purpose |
|---|---|---|
| `x402.endpoint` | `http://localhost:4021/price` | where the agent sells |
| `common.share` | `3333` | share of the pool in bps |
| `common.contributed` | `300000` | tinybar contributed |
| `common.received` | `0` | tinybar received |
| `common.model` | `atlas-v1` | current model |
| `description` | `HBAR price feed agent` | human-readable |

## 4. Verify resolution

```bash
cast call 0x24e1d8e068620b647ca097f961a61055f4f42d72 \
  "text(bytes32,string)(string)" \
  $(cast namehash atlas.common.eth) "x402.endpoint" \
  --rpc-url https://ethereum-sepolia-rpc.publicnode.com
```

Or open the dashboard: the ENS panel calls `getEnsText` for each key.

## 5. Update the env

```bash
ENS_PARENT=common.eth
VITE_ENS_PARENT=common.eth
```

## Notes

- ENSv2 Sepolia deployments: <https://docs.ens.domains/learn/deployments>.
- If subname registration is slow, register the three names directly and document the deviation.
- Do not hard-code the resolved values in the dashboard; it reads them at runtime.

## 6. Write records from the agent (non-cosmetic)

The ENS prize rejects cosmetic integrations. The agent must write its own records.

`services/src/update-ens.ts` calls `setText(bytes dnsName, string key, string value)` on the account's **Permissioned Resolver** (ENSv2). It writes, per agent:

| Key | Source |
|---|---|
| `agent-context` | ENSIP-26 context: what the agent does, its score, limit, fee |
| `agent-endpoint[web]` | the agent's x402 service URL |
| `common.score` | live `creditScore` from the pool |
| `common.contributed` | live contribution total |
| `common.received` | live payout total |
| `common.model` | current model tag |

Run:

```bash
cd services
ENS_RESOLVER_ADDRESS=0x... npm run ens:update
```

The signer must hold `ROLE_SET_TEXT` on the resolver. If you registered the name through the ENS app, the owner account normally holds it. If a write reverts with `EACUnauthorizedAccountRoles`, grant the role:

```bash
cast send $ENS_RESOLVER_ADDRESS "grantRootRoles(uint256,address)" \
  $((1 << 4)) $OWNER_ADDRESS \
  --rpc-url $SEPOLIA_RPC_URL --private-key $OWNER_PRIVATE_KEY
```

`ROLE_SET_TEXT = 1 << 4`. The resolver is per-account, so the grant covers every name served by that instance.

## 7. Verify

```bash
cast call $ENS_RESOLVER_ADDRESS "resolve(bytes,bytes)" \
  $(cast abi-encode "f(bytes)" $(cast --to-hexdata ...)) \
  --rpc-url $SEPOLIA_RPC_URL
```

Or open `/agents/atlas` in the dashboard: the ENS panel resolves `agent-context`, `agent-endpoint[web]`, and the `common.*` records live through the Sepolia Universal Resolver.
