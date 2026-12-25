import { fallbackCommentary, createCommentaryGenerator } from './commentary.js'

// The lease expires after a crash. Never hold a DB lock during a provider call.
const claim = `
  WITH pending AS (
    SELECT match_id, seq FROM balls WHERE commentary_due <= now()
    ORDER BY commentary_due LIMIT $1 FOR UPDATE SKIP LOCKED
  )
  UPDATE balls b SET commentary_due = now() + interval '15 seconds',
    commentary_attempts = commentary_attempts + 1
  FROM pending p WHERE b.match_id = p.match_id AND b.seq = p.seq
  RETURNING b.match_id AS "matchId", b.seq, b.commentary_attempts AS attempt,
    b.striker, b.bowler, b.batter_runs AS "batterRuns", b.extras,
    b.is_wicket AS "isWicket", b.total_runs AS runs, b.total_wickets AS wickets`

async function processBall(db, ball, generate, onCommentary) {
  let line
  try {
    line = ball.attempt > 2 ? fallbackCommentary(ball) : await generate(ball)
  } catch {
    if (ball.attempt >= 2) line = fallbackCommentary(ball)
  }
  // An expired worker cannot overwrite a newer attempt.
  const { rowCount } = await db.query(
    `UPDATE balls SET commentary = $4, commentary_source = $5,
       commentary_due = CASE WHEN $4::text IS NULL THEN now() + interval '2 seconds' END
     WHERE match_id = $1 AND seq = $2 AND commentary_attempts = $3`,
    [ball.matchId, ball.seq, ball.attempt, line?.text, line?.source]
  )
  if (rowCount === 1 && line) onCommentary?.(ball.matchId, ball.seq, line)
}

export function startCommentaryWorker(db, isPrimary, { generate = createCommentaryGenerator(db), intervalMs = 500, onCommentary } = {}) {
  const active = new Set()
  let timer
  let stopped = false
  const log = error => console.error('Commentary worker failed', error.code ?? 'database error')

  async function poll() {
    if (!isPrimary() || active.size >= 5) return
    const { rows } = await db.query(claim, [5 - active.size])
    for (const ball of rows) {
      const job = processBall(db, ball, generate, onCommentary).catch(log).finally(() => active.delete(job))
      active.add(job)
    }
  }

  let pending
  function tick() {
    pending = poll().catch(log).finally(() => {
      if (!stopped) timer = setTimeout(tick, intervalMs)
    })
  }
  tick()
  return async function stop() {
    stopped = true
    clearTimeout(timer)
    await pending
    await Promise.all(active)
  }
}
