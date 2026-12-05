# Deploy the score API

The Most Profitable Agent prize needs a public endpoint and a counterparty that is not the builder. The code is ready; this is the operational step.

## Railway (fastest)

1. Push the repo to GitHub.
2. New Project → Deploy from GitHub.
3. Set **Root Directory** to `services`.
4. Railway detects the `Dockerfile`.
5. Add the environment variables from `.env.example` (at minimum `SCORE_ACCOUNT_ID`, `SCORE_PRIVATE_KEY`, `POOL_ADDRESS`, `HCS_TOPIC_ID`, `FACILITATOR_URL`).
6. Deploy. Railway gives you `https://<service>.up.railway.app`.

The score endpoint is then:

```
GET https://<service>.up.railway.app/score?address=0x...
GET https://<service>.up.railway.app/issuers
GET https://<service>.up.railway.app/health
```

## Fly.io

```bash
cd services
fly launch --dockerfile Dockerfile
fly secrets set SCORE_ACCOUNT_ID=... SCORE_PRIVATE_KEY=... POOL_ADDRESS=... HCS_TOPIC_ID=...
fly deploy
```

## Render

- New Web Service → Docker → root `services`.
- Add the same environment variables.
- Health check path: `/health`.

## What to verify after deploy

```bash
curl https://<url>/health
curl https://<url>/issuers
```

Then have an external buyer run:

```bash
cd services
SCORE_URL=https://<url> npm run score:buy -- 0xAgentAddress
```

`score-buyer.ts` currently points at `localhost`; set `SCORE_URL` and use it in the buyer if you deploy the API separately. The buyer must be a wallet that is not the builder's.

## Honest boundary

Deploying the API does not create revenue. The prize requires a payment from a counterparty that is not us. Onboard one other team's agent and record the transaction.
