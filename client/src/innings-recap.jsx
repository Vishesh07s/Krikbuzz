import React, { useEffect, useState } from 'react'

export function InningsRecap({ matchId, refreshSeq }) {
  const [summary, setSummary] = useState(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let retry

    async function load() {
      try {
        const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/innings-summary', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
        })
        if (!response.ok) throw new Error('Recap request failed')
        const { summary } = await response.json()
        if (controller.signal.aborted) return
        setSummary(summary)
        setError(false)
        if (summary?.pending) retry = setTimeout(load, 3000)
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }

    load()
    return () => {
      controller.abort()
      clearTimeout(retry)
    }
  }, [matchId, refreshSeq, attempt])

  const { recap, roundId, innings, pending } = summary ?? {}
  return (
    <section className="leaders" aria-labelledby="recap-heading">
      <h2 id="recap-heading">Innings recap</h2>
      {error && <button onClick={() => setAttempt(value => value + 1)}>Retry recap</button>}
      {recap ? (
        <>
          <p>Round {roundId} / Innings {innings} / {recap.source === 'ai' ? 'AI-assisted' : 'Scorecard recap'}</p>
          <p>{recap.text}</p>
          <ul>{recap.highlights.map(highlight => <li key={highlight}>{highlight}</li>)}</ul>
        </>
      ) : (
        <p>{error ? 'Recap unavailable.' : pending ? 'Preparing recap...' : 'A recap appears after an innings finishes.'}</p>
      )}
    </section>
  )
}
