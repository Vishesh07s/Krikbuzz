import { summarizeInnings } from './innings-summary.js'

export function startInningsSummaryWorker(db, isPrimary, { intervalMs = 2000, providerOptions } = {}) {
  let timer
  let pending
  let stopped = false

  async function processNext() {
    if (!isPrimary()) return
    // Claim one job. A crash leaves it available again when the lease expires.
    const { rows: [job] } = await db.query(`
      WITH pending AS (
        SELECT match_id, round_id, innings FROM innings_summaries
        WHERE due_at <= now() ORDER BY due_at LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE innings_summaries s
      SET due_at = now() + interval '30 seconds', attempts = s.attempts + 1
      FROM pending p
      WHERE (s.match_id, s.round_id, s.innings) = (p.match_id, p.round_id, p.innings)
      RETURNING s.*
    `)
    if (!job) return

    const inningsKey = [job.match_id, job.round_id, job.innings]
    const { rows: balls } = await db.query(`
      SELECT seq, round_id AS "roundId", innings, over, striker, bowler,
             batter_runs AS "batterRuns", extras, is_legal AS "isLegal",
             is_wicket AS "isWicket", total_runs AS runs, total_wickets AS wickets,
             total_legal_balls AS "legalBalls"
      FROM balls WHERE match_id = $1 AND round_id = $2 AND innings = $3 AND seq <= $4
      ORDER BY seq
    `, [...inningsKey, job.final_seq])
    const recap = balls.at(-1)?.seq === job.final_seq
      ? await summarizeInnings(balls, job.target_runs, { ...providerOptions, db })
      : null

    // Only the current lease can finish a job. A null recap marks invalid history as processed.
    await db.query(`
      UPDATE innings_summaries SET recap = $5, due_at = NULL
      WHERE match_id = $1 AND round_id = $2 AND innings = $3 AND attempts = $4
    `, [...inningsKey, job.attempts, recap])
  }

  function tick() {
    pending = processNext().catch(error => {
      console.error('Innings summary worker failed', error.code ?? 'database error')
    }).finally(() => {
      if (!stopped) timer = setTimeout(tick, intervalMs)
    })
  }

  tick()
  return async function stop() {
    stopped = true
    clearTimeout(timer)
    await pending
  }
}
