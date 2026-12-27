import express from 'express'
import { predictionTarget } from './prediction-target.js'
import { requireAuth } from './require-auth.js'
import { OVERS_PER_INNINGS } from './scoring.js'

import { predictionBuckets, readLatestPredictionResult } from './prediction-scoring.js'

async function savePrediction(client, matchId, userId, entry) {
  const { rows: [match] } = await client.query(
    'SELECT * FROM matches WHERE id = $1 FOR UPDATE', [matchId]
  )
  if (!match) return { status: 404, body: { error: 'Match not found' } }

  // This read must happen after acquiring the match lock.
  const { rows: [latest] } = await client.query(
    'SELECT over FROM balls WHERE match_id = $1 AND seq = $2', [matchId, match.last_seq]
  )
  const target = predictionTarget(match, latest?.over)
  if (entry.innings !== target.innings || entry.over !== target.over ||
      (entry.roundId !== undefined && entry.roundId !== target.roundId)) {
    return { status: 409, body: { error: 'Prediction window changed', predictionTarget: target } }
  }

  const { rows: [saved] } = await client.query(
    `INSERT INTO predictions (match_id, round_id, innings, over, user_id, bucket)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING
     RETURNING bucket, points`,
    [matchId, target.roundId, target.innings, target.over, userId, entry.bucket]
  )
  if (!saved) return { status: 409, body: { error: 'Prediction already submitted' } }
  return { status: 201, body: { prediction: { ...target, ...saved } } }
}

export function predictionsRouter(pool, secret) {
  const router = express.Router()
  router.get('/:id/predictions/me', requireAuth(secret), async (req, res) => {
    if (req.auth.role !== 'fan') return res.status(403).json({ error: 'Fan access required' })
    const latestResult = await readLatestPredictionResult(pool, req.params.id, req.auth.userId)
    res.set('Cache-Control', 'no-store').json({ latestResult })
  })

  router.post('/:id/predictions', requireAuth(secret), express.json({ limit: '4kb' }), async (req, res) => {
    if (req.auth.role !== 'fan') return res.status(403).json({ error: 'Fan access required' })
    const { roundId, innings, over, bucket } = req.body ?? {}
    if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 1 || over > OVERS_PER_INNINGS ||
        !predictionBuckets.includes(bucket) || (roundId !== undefined && (!Number.isSafeInteger(roundId) || roundId < 1))) {
      return res.status(400).json({ error: 'Invalid prediction details' })
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await savePrediction(client, req.params.id, req.auth.userId, { roundId, innings, over, bucket })
      await client.query('COMMIT')
      return res.status(result.status).json(result.body)
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  })
  return router
}
