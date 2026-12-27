import React from 'react'

export const recentLimit = 8

export function mergeRecent(current, incoming) {
  const bySeq = new Map(current.map(ball => [ball.seq, ball]))
  for (const ball of incoming) {
    const existing = bySeq.get(ball.seq)
    if (!existing) bySeq.set(ball.seq, ball)
    else if (!existing.commentary && ball.commentary) {
      bySeq.set(ball.seq, { ...existing, commentary: ball.commentary, commentarySource: ball.commentarySource })
    }
  }
  return [...bySeq.values()].sort((a, b) => b.seq - a.seq).slice(0, recentLimit)
}

function outcome(ball) {
  if (ball.isWicket) return 'Wicket'
  if (!ball.isLegal) return ball.extras === 1 ? 'Wide' : ball.extras + ' extras'
  const runs = ball.batterRuns + ball.extras
  if (runs === 0) return 'Dot ball'
  return runs === 1 ? '1 run' : runs + ' runs'
}

function outcomeBadge(ball) {
  if (ball.isWicket) return { text: 'W', style: 'wicket' }
  if (!ball.isLegal) return { text: ball.extras === 1 ? 'Wd' : ball.extras + 'Ex', style: 'extras' }
  if (ball.batterRuns === 6) return { text: '6', style: 'six' }
  if (ball.batterRuns === 4) return { text: '4', style: 'four' }
  const runs = ball.batterRuns + ball.extras
  return { text: runs, style: runs === 0 ? 'dot' : 'runs' }
}

export function RecentDeliveries({ balls, commentaries, status, onRetry }) {
  const bySeq = new Map(commentaries.map(line => [line.seq, line]))
  return (
    <section className="recent" aria-labelledby="recent-heading">
      <h2 id="recent-heading" tabIndex={-1}>AI Commentary</h2>
      <p className="commentary-note">Gemini selects a style for each delivery outcome. Each line uses the recorded ball data.</p>
      {balls.length > 0 ? (
        <ol className="delivery-list" reversed>
          {balls.map(ball => {
            const line = bySeq.get(ball.seq) ?? ball
            const badge = outcomeBadge(ball)
            return (
              <li key={ball.seq}>
                <div>
                  <strong>{ball.bowler} to {ball.striker}</strong>
                  <span className="delivery-meta">Round {ball.roundId} / Innings {ball.innings} / Over {ball.over}</span>
                  {line.commentary && (
                    <p className="delivery-commentary">
                      {line.commentarySource !== 'ai' && <span className="commentary-fallback">Scorecard fallback</span>}
                      {line.commentary}
                    </p>
                  )}
                </div>
                <span className={'outcome ' + badge.style} role="img" aria-label={outcome(ball)}>
                  {badge.text}
                </span>
              </li>
            )
          })}
        </ol>
      ) : status === 'loading' ? (
        <p role="status">Loading deliveries...</p>
      ) : status === 'ready' && (
        <p role="status">Waiting for the first delivery.</p>
      )}
      {status === 'error' && (
        <div>
          <p role="alert">{balls.length ? "Couldn't refresh recent deliveries." : "Couldn't load recent deliveries."}</p>
          <button onClick={onRetry}>Try again</button>
        </div>
      )}
    </section>
  )
}
