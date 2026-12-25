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

export function RecentDeliveries({ balls, commentaries, status, onRetry }) {
  const bySeq = new Map(commentaries.map(line => [line.seq, line]))
  return (
    <section className="recent" aria-labelledby="recent-heading">
      <h2 id="recent-heading" tabIndex={-1}>Recent deliveries</h2>
      {balls.length > 0 ? (
        <ol className="delivery-list" reversed>
          {balls.map(ball => {
            const line = bySeq.get(ball.seq) ?? ball
            return (
              <li key={ball.seq}>
                <div>
                  <strong>{ball.bowler} to {ball.striker}</strong>
                  <span className="delivery-meta">Round {ball.roundId} / Innings {ball.innings} / Over {ball.over}</span>
                  {line.commentary && (
                    <p className="delivery-commentary">
                      <strong>{line.commentarySource === 'ai' ? 'AI-selected template' : 'Fallback commentary'}</strong>
                      {' - '}{line.commentary}
                    </p>
                  )}
                </div>
                <span className={ball.isWicket ? 'outcome wicket' : 'outcome'}>{outcome(ball)}</span>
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
