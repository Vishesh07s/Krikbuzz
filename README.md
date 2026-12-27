# Krikbuzz Live

Krikbuzz Live is a simulated cricket match centre for the India AI Open Hackathon. The demo loops through matches, streams committed deliveries over WebSockets and lets fans predict overs, follow rankings, chat and ask about recorded match facts.

Krikbuzz Live is a fan simulation. Team badges are sourced from the official IPL pages for [Royal Challengers Bengaluru](https://www.iplt20.com/teams/royal-challengers-bengaluru) and [Punjab Kings](https://www.iplt20.com/teams/punjab-kings).

## Run locally

Use Node.js 24 LTS for the deployment target and PostgreSQL. Local release checks used Node.js 22.22.0 and PostgreSQL. Create an empty local database named `krikbuzz` and run these PowerShell commands from the repository root.

```powershell
npm.cmd ci --include=dev
Copy-Item .env.example .env
```

Set the values below in the local `.env`. If a database password contains URL-reserved characters, percent-encode the password portion of the connection URL. Use a fresh Gemini key and keep credentials out of Git.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Stable random secret, at least 32 characters |
| `GEMINI_API_KEY` | Optional locally for live moderation, flexible Ask questions and new commentary styles |
| `PORT` | Defaults to 3000 |

Generate a local JWT secret with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.

```powershell
npm.cmd run db:migrate
npm.cmd run build
npm.cmd start
```

Open http://localhost:3000 to watch as a guest. For frontend development, run `npm.cmd run dev:server` and `npm.cmd run dev` in separate terminals. Vite proxies HTTP and WebSocket requests to port 3000 by default.

Signup creates a fan. To verify the admin route on your own database, create a dedicated test fan and, as the database operator, promote that account. Replace the sample email with its lowercase email and sign in again to obtain an admin token.

```sql
UPDATE users SET role = 'admin' WHERE email = 'demo-admin@example.test' RETURNING id, role;
```

`POST /api/matches/demo/simulate` requires a Bearer token for the admin account. Fan accounts can predict and post moderated chat.

## AI usage log

- **Development** ? Codex assisted with implementation, tests, debugging and documentation. Playwright MCP verified browser behavior including mobile layouts, reconnect, chat and offline reload.
- **Product** ? Gemini 3.1 Flash-Lite selects grounded commentary styles and innings recaps, classifies Ask intent and moderates fan chat. The backend owns match facts, scoring, validation and fallback behavior.

## Architecture and scoring

See [ARCHITECTURE.md](ARCHITECTURE.md) for the system diagram, data model and trade-offs.

- **Express and React** serve one match centre with a REST snapshot and a raw WebSocket connection. The production server serves the compiled frontend on the same port. See [server entry point](server/src/index.js) and [client entry point](client/src/main.jsx).
- **PostgreSQL and the simulator** use a session lock to elect one writer. A transaction stores each delivery, advances the score and settles any completed over. WebSocket publication follows commit. See [simulator leadership](server/src/simulator-primary.js) and [delivery transaction](server/src/deliveries.js).
- **Reconnect** uses the last applied ball sequence. The server replays committed history through a cutoff, then drains buffered live deliveries. Commentary and chat have separate frame types. See [WebSocket feed](server/src/live.js) and [client cursor](client/src/live-score.js).
- **Predictions** use one-based innings and overs. The first delivery, including a wide, locks the target over. A correct bucket earns 10 points, an adjacent bucket 3 and any other bucket 0. Extras count in over totals. See [prediction rules](server/src/predictions.js) and [settlement](server/src/prediction-scoring.js).
- **Gemini** classifies Ask intent and moderates chat. The server assembles Ask answers from PostgreSQL, including top scorer ties. Commentary uses an AI-selected style cached by delivery outcome and inserts the current delivery facts locally. Provider errors use labeled commentary fallback. Chat fails closed, while exact Ask shortcuts can fall back to fixed intent matching. See [Ask facts](server/src/ask-facts.js), [moderation](server/src/moderation.js) and [commentary](server/src/commentary.js).

## Contract verification

See the [organizer requirements](CONTRACT.md). Evidence below is from local checks.

| Requirement | Status | Evidence |
|---|---|---|
| M1 Auth | Local pass | Signup and login worked. The real simulate route returned 401 for a guest, 403 for a fan and 201 for an admin. [Auth integration](tests/auth.integration.test.mjs) |
| M2 Feed | Local pass | The demo aims for one delivery every 2.5 seconds. Verified scoring, sequence, persistence and replay. Public continuous uptime remains unverified. [Scoring](tests/scoring.test.mjs) and [transaction publication](tests/simulator-publish.integration.test.mjs) |
| M3 Realtime | Local pass, public pending | The local acceptance probe delivered six balls to each of 50 clients with a 6 ms maximum arrival spread and verified REST and reconnect. [Realtime probe](scripts/realtime.mjs) |
| M4 Predictions | Local pass | Settlement, first-ball locking and adjacent points verified. The browser demo awarded 3 points for a 6-10 pick on a 20-run over. [Prediction target](tests/prediction-target.test.mjs) and [settlement](tests/prediction-scoring.integration.test.mjs) |
| M5 Chat | Local pass | Real Gemini accepted a safe message and blocked an abusive one with 422. Playwright verified two-client delivery. The integration test covers ordering, moderation failure and the sixth-message 429. [Chat integration](tests/chat.integration.test.mjs) |
| M6 AI | Partial | Real Gemini Ask and unsupported-question refusal verified. Every new delivery gets its own grounded line using cached AI selection or labeled fallback. Judge acceptance of cached AI selection is unconfirmed. [Ask integration](tests/ask.integration.test.mjs) and [commentary cache](tests/commentary.test.mjs) |
| Engineering and M7 | Partial | 27/27 tests and the production build passed. The 11 migrations applied to a clean demo database. Playwright covered 360px, 390px and desktop, keyboard section focus and loading/error states. Public release and manual screen-reader verification are pending. |

Run the suite against a dedicated local test database after migrations.

```powershell
npm.cmd test
node scripts/realtime.mjs http://localhost:3000
```

## 90-second demo

- **0-20s** Open the live match as a guest. Point out the score and the newest delivery, then show the same update in a second window.
- **20-40s** Sign in as a fan and predict the next over. Have a previously settled prediction ready to show the leaderboard points.
- **40-60s** Send a safe message and show it in both windows. Show that an abusive message is rejected.
- **60-75s** Ask who has the most runs and then ask who will win tomorrow. Show the stored-data answer and the refusal.
- **75-90s** Reconnect a paused viewer and show replay followed by live play. Explain that PostgreSQL stores each delivery before broadcast.

## Deployment and limits

See the [deployment runbook](DEPLOYMENT.md). The public URL, uptime, redeploy takeover and public 50-client probe remain unverified. The deployment runbook uses one persistent web instance. Redis WebSocket fan-out is available as an optional mode. The innings recap shows three highlights from the latest completed innings. Gemini selects among verified summaries. A scorecard recap is available when Gemini cannot respond.

### Offline scorecard

Run `npm run build` and `npm start`. Open the production build on localhost or HTTPS, wait for a score and an active service worker, then switch DevTools Network to Offline and reload normally. Check the saved score and timestamp. Restore the network and wait for Connected or select Try live score. The app retries after 10 seconds if the browser misses the online event. The first visit needs connectivity and browser storage. Only static files and a public score snapshot are saved by this feature. Public installation and offline behavior still need verification.

The development Gemini Free Tier provides 15 requests per minute and 500 per day for the configured project. The app reserves 150 daily attempts for Ask, 250 for chat and 50 for commentary, leaving 50 of the observed allowance unused. Requests from other tools or instances with separate databases can also consume provider quota. Cached commentary keeps API use low, and no direct provider call is required to render an existing template.

### Two WebSocket gateways with Redis

Start two app processes on different ports with the same `DATABASE_URL`, `REDIS_URL` and `REDIS_CHANNEL`. Use a dedicated Redis channel per environment. Run migrations before starting the apps. In PowerShell, set `$env:PORT = '3000'` in one terminal and `$env:PORT = '3001'` in another, then run `npm start` in both. Compare the score on both ports, or run `node scripts/realtime.mjs http://localhost:3001` against the second gateway. Leave `REDIS_URL` blank for the single-instance deployment.

One PostgreSQL-elected primary writes simulator deliveries and accepts chat and admin simulation POSTs. Route those POSTs to the primary if deploying behind a load balancer. Both gateways serve reads and WebSocket viewers. Redis fans out live events. Reconnecting viewers recover missed deliveries from PostgreSQL.
