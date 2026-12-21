# Organiser requirements transcribed from the four screenshots
Deadline 27 December 2026, 11:59 PM. Check submission portal for any further fields. Screenshot does not specify all JSON fields or codes. Document choices separately.
~~~
GET  /api/health -> {"status":"ok"}
POST /api/auth/signup {email,password,name} -> {token,user}
POST /api/auth/login {email,password} -> {token,user}
GET  /api/matches
GET  /api/matches/:id/balls?since=<seq> -> {"balls":[...]} every ball strictly after seq
WS   /ws?matchId=<id>&since=<seq> -> JSON per delivery with type "ball" and increasing integer seq
POST /api/matches/:id/predictions {innings,over,bucket} bucket string "0-5", "6-10" or "11+"
GET  /api/matches/:id/leaderboard
POST /api/matches/:id/chat {text}
POST /api/matches/:id/ask {question} -> {"answer":"..."}
POST /api/matches/:id/simulate admin only
~~~
Bearer token auth. Persistent users, balls, predictions and chat. Match id demo always live, at least one delivery every 3 seconds forever. Build the simulator.

| Evaluation | Points | Acceptance |
|---|---:|---|
| M1 Auth |10| Signup and login, fan and admin enforced on server |
| M2 Feed |12| Correct runs, wickets, overs from legal balls, run rate, sequence and replay |
| M3 Realtime |20| 50 clients on live link, every ball to each within 1 second, reconnect with last seq, missed balls in order before live |
| M4 Predictions |15| One prediction per fan for next over before it starts, lock at start. 10 correct, 3 next bucket, live leaderboard |
| M5 Chat |10| Realtime per match, 5 messages per 10s, AI blocks abuse with HTTP 422 |
| M6 AI |18| Nonblocking one-line AI commentary per delivery from ball data only. Ask from stored data including top scorer, never invent numbers, refuse unsupported questions |
| Engineering incl. M7 |15| Contract and unit tests, docs, meaningful commits, mobile responsive, keyboard and screen-reader basics, loading, empty and error states |

Good to have G1 two WS instances via Redis Pub/Sub. G2 AI innings summary with 3 highlights.
Bonus row +30 says any bonus feature working live. Options are wicket push notifications, offline PWA scorecard, voice Ask. No individual breakdown shown.
Walkthrough covers reconnect, hallucination prevention and what fails first at 100,000 fans.
