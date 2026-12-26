# Deploy Krikbuzz Live

The app uses one always-on Node web service and PostgreSQL. Express serves the React build, REST API and WebSocket on the same public URL. Render is one documented hosting option. A public host has not been selected. The service needs an always-on Node process, persistent PostgreSQL, HTTPS and WebSocket upgrades. The Render configuration below assumes a paid instance.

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
