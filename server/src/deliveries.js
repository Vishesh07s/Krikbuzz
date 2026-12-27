import { advanceDemoInnings, inningsComplete, overSettled, scoreDelivery } from './scoring.js'
import { activeDemoPlayers, demoPlayers, makeDemoDelivery, nextBattingPair } from './demo-delivery.js'
import { settleOver } from './prediction-scoring.js'

export function recordDemoDelivery(pool, random = Math.random) {
  return recordDelivery(pool, 'demo', null, { loopDemo: true, random })
}

export async function recordDelivery(pool, matchId, delivery, { loopDemo = false, random = Math.random } = {}) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows: [match] } = await client.query(
      'SELECT * FROM matches WHERE id = $1 FOR UPDATE',
      [matchId]
    )
    if (!match) throw Object.assign(new Error('Match not found'), { code: 'MATCH_NOT_FOUND' })

    let players
    if (loopDemo) {
      if (advanceDemoInnings(match)) {
        match.striker_index = null
        match.non_striker_index = null
        if (match.innings === 1) match.roster_version = 2
      }
      players = demoPlayers(match)
      const { striker, bowler } = players
      delivery = delivery ? { ...delivery, striker, bowler } : makeDemoDelivery({ striker, bowler }, random)
    }

    const { over, runs, wickets, legalBalls } = scoreDelivery(
      { runs: match.runs, wickets: match.wickets, legalBalls: match.legal_balls },
      delivery
    )
    const [strikerIndex, nonStrikerIndex] = players
      ? nextBattingPair(players, delivery, { wickets, legalBalls })
      : [match.striker_index, match.non_striker_index]
    const nextPlayers = loopDemo ? activeDemoPlayers({
      ...match, runs, wickets, legal_balls: legalBalls,
      striker_index: strikerIndex, non_striker_index: nonStrikerIndex
    }) : null
    const seq = match.last_seq + 1
    await client.query(
      `INSERT INTO balls (match_id, seq, round_id, innings, over, striker, bowler,
         batter_runs, extras, is_legal, is_wicket, total_runs, total_wickets, total_legal_balls,
         roster_version, next_striker_index, next_non_striker_index)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [matchId, seq, match.round_id, match.innings, over, delivery.striker, delivery.bowler,
        delivery.batterRuns, delivery.extras, delivery.isLegal, delivery.isWicket, runs, wickets, legalBalls,
        nextPlayers ? match.roster_version : null, nextPlayers ? strikerIndex : null, nextPlayers ? nonStrikerIndex : null]
    )
    await client.query(
      `UPDATE matches
       SET last_seq = $2, runs = $3, wickets = $4, legal_balls = $5, round_id = $6,
           innings = $7, target_runs = $8, striker_index = $9, non_striker_index = $10, roster_version = $11
       WHERE id = $1`,
      [matchId, seq, runs, wickets, legalBalls, match.round_id, match.innings, match.target_runs ?? null, strikerIndex, nonStrikerIndex, match.roster_version]
    )
    const score = { innings: match.innings, runs, wickets, legalBalls, targetRuns: match.target_runs }
    if (inningsComplete(score)) {
      await client.query(
        `INSERT INTO innings_summaries (match_id, round_id, innings, final_seq, target_runs)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (match_id, round_id, innings) DO NOTHING`,
        [matchId, match.round_id, match.innings, seq, score.targetRuns ?? null]
      )
    }
    if (overSettled(delivery, score)) {
      await settleOver(client, matchId, { roundId: match.round_id, innings: match.innings, over })
    }
    await client.query('COMMIT')
    return {
      ...delivery, type: 'ball', matchId, seq, roundId: match.round_id,
      innings: match.innings, over, runs, wickets, legalBalls, nextPlayers
    }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
