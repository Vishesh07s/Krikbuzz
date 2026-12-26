import React, { useEffect, useState } from 'react'

export function Leaderboard({ matchId, refreshSeq }) {
  const [entries, setEntries] = useState(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadLeaderboard() {
      try {
        const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/leaderboard', {
          signal: controller.signal,
          cache: 'no-store'
        })
        if (!response.ok) throw new Error('Leaderboard request failed')
        const { leaderboard } = await response.json()
        if (controller.signal.aborted) return
        setEntries(leaderboard)
        setError(false)
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }

    loadLeaderboard()
    return () => controller.abort()
  }, [matchId, refreshSeq, attempt])

  return (
    <section className="leaders" aria-labelledby="leaderboard-heading">
      <h2 id="leaderboard-heading" tabIndex={-1}>Leaderboard</h2>
      {error && (
        <div>
          <p role="alert">{entries?.length ? "Couldn't refresh rankings. Showing the last update." : "Couldn't load rankings."}</p>
          <button onClick={() => { setError(false); setAttempt(value => value + 1) }}>Try again</button>
        </div>
      )}
      {!error && entries === null && <p role="status">Loading rankings...</p>}
      {!error && entries?.length === 0 && <p role="status">Rankings appear after the first prediction is scored.</p>}
      {entries?.length > 0 && (
        <table aria-labelledby="leaderboard-heading">
          <thead><tr><th scope="col">Rank</th><th scope="col">Fan</th><th scope="col">Points</th></tr></thead>
          <tbody>
            {entries.map(entry => (
              <tr key={entry.userId}><td>{entry.rank}</td><th scope="row">{entry.name}</th><td>{entry.points}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
