# Deploy Krikbuzz Live

The app uses one always-on Node web service and PostgreSQL. Express serves the React build, REST API and WebSocket on the same public URL. The host needs persistent PostgreSQL, HTTPS and WebSocket upgrades.

## Submission uptime

Keep the same public URL available without manual startup through 31 January 2027. The portal locks submitted links. Prefer a supervised cloud VM, with persistent PostgreSQL storage and an HTTPS proxy that supports WebSocket upgrades. For eligible students, Azure for Students offers credit without a credit card. Check the actual VM, disk and network estimate before provisioning, keep the spending limit enabled and leave the subscription on its student plan.

On the host, configure automatic starts for PostgreSQL, the Node process and the HTTPS proxy. Verify recovery after restarting Node, then repeat after rebooting the host. Keep the HTTPS hostname stable and verify the public link and health endpoint in a signed-out browser. At one delivery per 2.5 seconds, 35 days can add about 1.21 million ball rows. Check database growth and let normal PostgreSQL maintenance run. Avoid public database and admin ports.

- [Azure for Students](https://azure.microsoft.com/en-us/free/students)
- [Azure student credit and subscription limits](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/azurestudents-subscription-disabled)

## Free Windows preview and fallback

Use a dedicated PostgreSQL database and a dedicated, non-superuser owner. In an ignored `.env.demo.local` file, set `HOST=127.0.0.1`, `PORT=3100`, `DATABASE_URL`, a new `JWT_SECRET` and a fresh `GEMINI_API_KEY`. Leave `REDIS_URL` empty for one public app process. Rotate any previously shared secrets. Keep Windows awake and connected while the link needs to work.

From the repository root in PowerShell, with those demo settings in the file:

```powershell
node --env-file=.env.demo.local scripts/migrate.mjs
npm.cmd run build
node --env-file=.env.demo.local server/src/index.js
```

For a stable URL from the same PC, sign in to Tailscale and run `tailscale funnel --bg --https=443 3100` from Administrator PowerShell. Follow the approval link if shown. Check the published address with `tailscale funnel status`. The Node process and PostgreSQL must remain running. Use this setup for submission only if the machine can stay powered and recover automatically through the full judging window. Remove the public route after judging with `tailscale funnel --bg --https=443 off`.

For a short preview before submission, use `cloudflared tunnel --url http://127.0.0.1:3100`. The generated URL can change when the tunnel restarts.

- [Tailscale Funnel setup and CLI](https://tailscale.com/docs/reference/tailscale-cli/funnel)
- [Cloudflare Quick Tunnel limits](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

## Render setup

1. Push the project to an authorized Git remote, then connect that repository and branch to a Render Web Service.
2. Create Render PostgreSQL in the same region. Copy its internal URL to the web service's DATABASE_URL setting.
3. Choose a paid, always-on web instance and set the instance count to one. Free instances can sleep while the simulator needs to run continuously.
4. Configure the service as follows.

| Setting | Value |
|---|---|
| Runtime | Node |
| Root directory | Repository root |
| Build command | `npm ci --include=dev && npm run build` |
| Pre-deploy command | `npm run db:migrate` |
| Start command | `npm start` |
| Health check path | `/api/health` |
| NODE_VERSION | `24.x` |
| DATABASE_URL | Render PostgreSQL internal URL |
| JWT_SECRET | Unique random secret, at least 32 characters |
| GEMINI_API_KEY | Fresh server-side Gemini API key with access to Gemini 3.1 Flash-Lite |
| PORT | Render-provided value |

Generate a JWT secret locally with `node -p "require('node:crypto').randomBytes(32).toString('hex')"` and enter it directly in the hosting dashboard. Keep it stable across deployments and out of Git. Use separate database credentials from local development.

[Render deployment commands](https://render.com/docs/deploys) · [Node version](https://render.com/docs/node-version) · [PostgreSQL connection](https://render.com/docs/postgresql-creating-connecting) · [Free-instance limits](https://render.com/docs/free)

## Release checks

- [ ] Verify simulator takeover during a public redeploy. A PostgreSQL session lock allows one writer, and a standby instance asks its WebSocket clients to retry until it takes over. Local two-process takeover passed.
- [ ] Open the public HTTPS URL in a private browser window. Confirm the scoreboard and delivery list update without signing in.
- [ ] GET /api/health returns HTTP 200. GET /api/matches lists demo and its lastSeq advances.
- [ ] Developer Tools shows a successful wss connection to /ws. Disconnect briefly and verify missed balls arrive in order after reconnect.
- [ ] From PowerShell, run the acceptance probe against your own public URL. Replace the sample host.

```powershell
node scripts/realtime.mjs https://your-service.onrender.com
```

- [ ] Record the 50-client result, public latency and reconnect outcome. Run again after redeploy and confirm lastSeq continues.
