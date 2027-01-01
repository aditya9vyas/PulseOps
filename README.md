# PulseOps

[Open the live dashboard](https://pulseops.aditya9vyassuas.workers.dev/) · Public status requires no sign-in.

Monitor HTTPS services, investigate outages and share live availability with a team.

The public page shows real HTTP results for selected services. Sign in with an owner key to add private or public monitors, delete monitors and issue revocable read-only viewer keys. Viewers can see private URLs, so keep credentials out of monitor URLs. Access keys are held in session storage. Browser alerts require permission and an open tab.

## How checks work

Cloudflare Cron Triggers invoke a Worker every five minutes. The Worker sends a GET request to each configured endpoint and stores up to 288 results per service in D1. HTTP 200–399 counts as available. Redirects are not followed. Response time measures time to response headers, including network overhead. The dashboard polls every minute and shows up to 48 recent samples in each strip. Uptime is the fraction of successful checks, not a time-based SLA.

A unique partial index permits one ongoing incident per monitor. Further failures leave it open until a successful check records recovery. The dashboard shows the latest 100 incidents. There is one probe location per run, with no regional quorum. The hosted version caps the workspace at ten monitors. Monitor only services you have permission to check.

## Run locally

Use Node 24 or newer.

```sh
npm ci
npm run build
npm test
npm start
```

Open http://127.0.0.1:3000 and use the first-run key printed in the terminal. Local mode uses SQLite and a Node worker thread on a one-minute schedule. It has its own empty database. To use the Docker variant, set OWNER_KEY to a long random value in a private .env file before first launch and run `docker compose up --build`. Compose adds Redis leases to prevent duplicate probes. Keep the local server bound to loopback.

## Deploy a separate hosted instance

1. Run `npm ci && npm run build` and sign in with `npx wrangler login`.
2. Create a D1 database with `npx wrangler d1 create pulseops-db`. Replace the database ID in wrangler.jsonc with your own.
3. Run `npx wrangler d1 execute pulseops-db --remote --file=schema.sql`.
4. Run `npx wrangler deploy`, then `npx wrangler secret put OWNER_KEY`. Enter a fresh random key. Repeat the secret command to rotate it.
5. Sign in, add an HTTPS endpoint and wait for the scheduled run.

To enable GitHub Actions tests, place ci.yml.example at .github/workflows/ci.yml. Deployment uses Wrangler separately. The hosted app uses D1 and Cloudflare scheduling directly, with no Redis or Docker service required.

An authenticated owner can run the hosted checks on demand by posting `{"action":"check"}` to `/api` with the owner access key in the Authorization header.
