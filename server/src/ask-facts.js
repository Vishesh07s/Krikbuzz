import { inningsComplete } from './scoring.js'

export async function readTopScorers(db, matchId) {
  const { rows } = await db.query(
    `SELECT m.round_id AS "roundId", top.striker, top.runs
     FROM matches m
     LEFT JOIN LATERAL (
       SELECT b.striker, SUM(b.batter_runs)::integer AS runs
       FROM balls b WHERE b.match_id = m.id AND b.round_id = m.round_id
       GROUP BY b.striker
       ORDER BY runs DESC FETCH FIRST 1 ROW WITH TIES
     ) top ON true
     WHERE m.id = $1
     ORDER BY top.striker`,
    [matchId]
  )
  if (!rows.length) return null
  const scorers = rows.filter(row => row.striker !== null).map(({ striker, runs }) => ({ striker, runs }))
  return { roundId: rows[0].roundId, scorers }
}

export async function readLastCompletedOver(db, matchId) {
  const { rows } = await db.query(
    `SELECT m.round_id AS "roundId", m.innings, m.runs, m.wickets,
            m.legal_balls AS "legalBalls", m.target_runs AS "targetRuns",
            b.innings AS "overInnings", b.over,
            SUM(b.batter_runs + b.extras)::integer AS "overRuns",
            COUNT(*) FILTER (WHERE b.is_wicket)::integer AS "overWickets",
            COUNT(*) FILTER (WHERE b.is_legal)::integer AS "overLegalBalls"
     FROM matches m
     LEFT JOIN balls b ON b.match_id = m.id AND b.round_id = m.round_id
     WHERE m.id = $1
     GROUP BY m.id, b.innings, b.over
     ORDER BY b.innings DESC, b.over DESC`,
    [matchId]
  )
  const [match] = rows
  if (!match) return null

  const complete = inningsComplete(match)
  const last = rows.find(row => row.over !== null &&
    (row.overLegalBalls === 6 || row.overInnings < match.innings || complete))
  const over = last ? {
    innings: last.overInnings, number: last.over, runs: last.overRuns,
    wickets: last.overWickets, legalBalls: last.overLegalBalls
  } : null
  return { roundId: match.roundId, over }
}

export async function readCurrentScore(db, id) {
  const { rows: [match] } = await db.query(
    `SELECT round_id AS "roundId", innings, runs, wickets,
            legal_balls AS "legalBalls", target_runs AS "targetRuns"
     FROM matches WHERE id = $1`, [id]
  )
  return match ?? null
}

export async function readRoundPlayerFacts(db, id) {
  const { rows } = await db.query(
    `SELECT b.striker, b.bowler, b.batter_runs AS "batterRuns", b.is_legal AS "isLegal", b.is_wicket AS "isWicket"
     FROM matches m JOIN balls b ON b.match_id = m.id AND b.round_id = m.round_id
     WHERE m.id = $1`, [id]
  )
  const players = new Map()
  const player = name => {
    if (!players.has(name)) players.set(name, { name, batting: null, bowling: null })
    return players.get(name)
  }
  let fours = 0
  let sixes = 0
  for (const ball of rows) {
    const striker = player(ball.striker)
    const bowler = player(ball.bowler)
    striker.batting ??= { runs: 0, legalBalls: 0, fours: 0, sixes: 0 }
    bowler.bowling ??= { legalBalls: 0, wickets: 0 }
    striker.batting.runs += ball.batterRuns
    striker.batting.legalBalls += Number(ball.isLegal)
    bowler.bowling.legalBalls += Number(ball.isLegal)
    bowler.bowling.wickets += Number(ball.isWicket)
    if (ball.batterRuns === 4) { fours++; striker.batting.fours++ }
    if (ball.batterRuns === 6) { sixes++; striker.batting.sixes++ }
  }
  return { fours, sixes, players: [...players.values()] }
}
