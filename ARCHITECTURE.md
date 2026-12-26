# Krikbuzz Live architecture

```mermaid
flowchart LR
  B["React match centre and service worker"] <-->|"HTTPS and WSS"| E["Express and WebSocket gateway"]
  E <-->|"Snapshots, replay, users and fan actions"| P[("PostgreSQL")]
  S["Elected simulator"] -->|"Commit deliveries and settle predictions"| P
  S -->|"Publish after commit"| E
  W["Commentary and innings recap workers"] <-->|"Claim and save jobs"| P
  E -->|"Ask intent and moderation"| G["Gemini"]
  W -->|"Select grounded commentary or recap"| G
  W -->|"Commentary updates"| E
  E <-->|"Optional fan-out"| R["Redis Pub/Sub"]
```

## Request and event flow

1. The browser loads the Vite build from Express and reads `GET /api/matches`. That snapshot includes the last committed delivery sequence. It then opens `/ws?matchId=demo&since=<seq>` using the snapshot cursor. See [client entry](client/src/main.jsx) and [client WebSocket](client/src/live-score.js).
2. The simulator uses a PostgreSQL session advisory lock to elect one writer. Each delivery locks the match row, inserts the new ball and updates the match, settles eligible predictions and queues a recap at an innings boundary. It publishes the ball after commit. The global match sequence continues across rounds. See [simulator leadership](server/src/simulator-primary.js) and [delivery transaction](server/src/deliveries.js).
3. The WebSocket gateway starts buffering before reading the committed cutoff. It replays history through the cutoff in sequence, drains newer buffered balls, then sends live events. Clients ignore duplicate ball sequences and reconnect from the last applied delivery on gaps. In optional Redis mode, every gateway receives the same published frames and serves its own sockets. See [gateway](server/src/live.js) and [Redis adapter](server/src/redis-live.js).
4. Signup creates a fan. Protected routes validate Bearer tokens and roles. Predictions serialize with delivery writes and close on the first delivery of the over, including wides. Chat moderation completes before saving a message. Chat and admin writes go to the primary instance. See [auth](server/src/signup.js), [authorization](server/src/require-auth.js), [predictions](server/src/predictions.js) and [chat](server/src/chat.js).
5. Ask validates the selected intent and renders PostgreSQL facts. Commentary workers choose a cached style by delivery outcome and insert only that delivery's facts. The innings worker reads one completed innings, lets Gemini choose among verified three-highlight recaps, saves the result and labels the fallback when needed. See [Ask](server/src/ask.js), [commentary worker](server/src/commentary-worker.js) and [innings worker](server/src/innings-summary-worker.js).

## Data model

| Data | Identity and use |
|---|---|
| Users | Unique email, salted password hash and fan or admin role |
| Matches and balls | Match ID identifies the loop. Each ball has a unique match ID and sequence. Round, innings and over identify its position within the simulation. |
| Predictions | One row per match, round, user, innings and over. Settled points are aggregated into the leaderboard. |
| Chat messages | Match and user references with saved message text and time. |
| Innings summaries | One job and recap per match, round and innings. The job records the final ball sequence and chase target. |
| AI data | Ball-level commentary and retry state, cached outcome styles, and shared Gemini quota reservations. |

Schema changes live in [server/db/migrations](server/db/migrations).

## Trade-offs

- Persisting before publishing allows replay after a process or Redis interruption. PostgreSQL remains the replay source. Large reconnect waves can increase database reads.
- One active simulator preserves scoring and prediction order. Additional gateways can spread fan-out, while socket count, bandwidth and backpressure still need load testing.
- Gemini chooses only allowed outputs. Match facts and rendered scores come from code and SQL. This limits flexibility and makes the app usable during commentary or recap provider outages.
- The PWA caches the static build and a public score snapshot. An offline reopen can show the last saved score and timestamp. Live actions need connectivity.
- The release can run as one supervised Node process with persistent PostgreSQL behind HTTPS. Optional Redis fan-out has been verified locally across two app instances. Public verification is pending.
