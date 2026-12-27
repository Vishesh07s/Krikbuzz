import express from 'express'
import { demoPlayers, activeDemoPlayers } from './demo-delivery.js'
import { formatOvers, runRate } from './scoring.js'
import { predictionTarget } from './prediction-target.js'

export async function readBalls(db, matchId, since, through = 2147483647) {
  const { rows } = await db.query(
    `SELECT seq, round_id AS "roundId", innings, over, striker, bowler,
            batter_runs AS "batterRuns", extras, is_legal AS "isLegal",
            is_wicket AS "isWicket", total_runs AS runs, total_wickets AS wickets,
            total_legal_balls AS "legalBalls", commentary, commentary_source AS "commentarySource",
            roster_version, next_striker_index, next_non_striker_index
     FROM balls
     WHERE match_id = $1 AND seq > $2 AND seq <= $3
     ORDER BY seq`,
    [matchId, since, through]
  )
  return rows.map(({ roster_version, next_striker_index, next_non_striker_index, ...ball }) => {
    if (next_striker_index == null || next_non_striker_index == null) return { ...ball, nextPlayers: null }
    const { striker, nonStriker, bowler } = demoPlayers({
      innings: ball.innings, legal_balls: ball.legalBalls, roster_version,
      striker_index: next_striker_index, non_striker_index: next_non_striker_index
    })
    return { ...ball, nextPlayers: { striker, nonStriker, bowler } }
  })
}

export function matchesRouter(db) {
  const router = express.Router()

  router.get('/', async (req, res) => {
    const { rows } = await db.query(
      `SELECT matches.*, latest.over AS last_delivery_over, current_over.deliveries
       FROM matches
       LEFT JOIN balls AS latest ON latest.match_id = matches.id AND latest.seq = matches.last_seq
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'seq', b.seq, 'batterRuns', b.batter_runs, 'extras', b.extras,
           'isLegal', b.is_legal, 'isWicket', b.is_wicket
         ) ORDER BY b.seq) AS deliveries
         FROM balls b
         WHERE b.match_id = matches.id AND b.round_id = matches.round_id
           AND b.innings = matches.innings AND b.over = latest.over AND b.seq <= matches.last_seq
       ) current_over ON true
       ORDER BY matches.id`
    )

    const matches = rows.map(row => ({
      id: row.id,
      roundId: row.round_id,
      innings: row.innings,
      lastSeq: row.last_seq,
      thisOver: row.deliveries ? {
        roundId: row.round_id, innings: row.innings, over: row.last_delivery_over, deliveries: row.deliveries
      } : null,
      nextPlayers: row.id === 'demo' ? activeDemoPlayers(row) : null,
      predictionTarget: predictionTarget(row, row.last_delivery_over),
      targetRuns: row.target_runs,
      runs: row.runs,
      wickets: row.wickets,
      legalBalls: row.legal_balls,
      overs: formatOvers(row.legal_balls),
      runRate: runRate(row.runs, row.legal_balls)
    }))

    res.json({ matches })
  })

  router.get('/:id/balls', async (req, res) => {
    const since = req.query.since ?? '0'
    if (typeof since !== 'string' || !/^\d+$/.test(since) || Number(since) > 2147483647) {
      return res.status(400).json({ error: 'since must be a non-negative sequence number' })
    }

    const balls = await readBalls(db, req.params.id, Number(since))
    res.json({ balls })
  })

  router.get('/:id/innings-summary', async (req, res) => {
    const { rows: [latest] } = await db.query(`
      SELECT recap, round_id AS "roundId", innings, due_at IS NOT NULL AS pending
      FROM innings_summaries WHERE match_id = $1
      ORDER BY round_id DESC, innings DESC LIMIT 1
    `, [req.params.id])
    res.set('Cache-Control', 'no-store').json({ summary: latest ?? null })
  })

  router.get('/:id/leaderboard', async (req, res) => {
    const { rows } = await db.query(
      `WITH totals AS (
         SELECT user_id, SUM(points) AS points
         FROM predictions
         WHERE match_id = $1 AND points IS NOT NULL
         GROUP BY user_id
       ), ranked AS (
         SELECT user_id, points, RANK() OVER (ORDER BY points DESC) AS rank
         FROM totals
       )
       SELECT ranked.user_id AS "userId", users.name, ranked.points, ranked.rank
       FROM matches
       LEFT JOIN ranked ON true
       LEFT JOIN users ON users.id = ranked.user_id
       WHERE matches.id = $1
       ORDER BY ranked.rank, ranked.user_id`,
      [req.params.id]
    )
    if (!rows.length) return res.status(404).json({ error: 'Match not found' })

    const leaderboard = rows.filter(row => row.userId !== null).map(row => ({
      userId: row.userId,
      name: row.name,
      points: Number(row.points),
      rank: Number(row.rank)
    }))
    return res.json({ leaderboard })
  })

  return router
}
