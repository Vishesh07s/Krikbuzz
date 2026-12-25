import React, { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { subscribeToScore } from './live-score.js'
import { mergeRecent, recentLimit, RecentDeliveries } from './recent-deliveries.jsx'
import { Leaderboard } from './leaderboard.jsx'
import { AskMatch } from './ask-match.jsx'
import { MatchChat, mergeChat } from './match-chat.jsx'
import { FanAccount } from './fan-account.jsx'
import { PredictionPanel } from './prediction-panel.jsx'
import { overSettled } from '../../server/src/scoring.js'
import './scoreboard.css'

function LiveScorecard({ snapshot, onReset, account }) {
  const [match, setMatch] = useState(snapshot)
  const [connection, setConnection] = useState('Connecting')
  const [balls, setBalls] = useState([])
  const [commentaries, setCommentaries] = useState([])
  const [messages, setMessages] = useState([])
  const [leaderboardSeq, setLeaderboardSeq] = useState(snapshot.lastSeq)
  const [historyStatus, setHistoryStatus] = useState('loading')
  const [historyRequest, setHistoryRequest] = useState({ through: snapshot.lastSeq })

  useEffect(() => {
    // The URL fragment can arrive before the score snapshot and its sections.
    const heading = document.getElementById(window.location.hash.slice(1))
    if (heading?.matches('main h2[tabindex="-1"]')) {
      heading.scrollIntoView()
      heading.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => subscribeToScore(snapshot, {
    onScore(next, ball) {
      setMatch(next)
      setBalls(previous => mergeRecent(previous, [ball]))
      if (overSettled(ball, next)) setLeaderboardSeq(ball.seq)
    },
    onChat(message) {
      setMessages(previous => mergeChat(previous, [message]))
    },
    onCommentary(line) {
      setCommentaries(previous => mergeRecent(previous, [line]))
    },
    onStatus(status, lastSeq) {
      setConnection(status)
      if (status === 'Connected') setHistoryRequest({ through: lastSeq })
    },
    onReset
  }), [snapshot, onReset])

  useEffect(() => {
    const { through } = historyRequest
    if (through === 0) {
      setHistoryStatus('ready')
      return
    }
    const controller = new AbortController()
    const since = Math.max(0, through - recentLimit)

    async function loadHistory() {
      try {
        const response = await fetch('/api/matches/' + encodeURIComponent(snapshot.id) + '/balls?since=' + since, {
          signal: controller.signal
        })
        if (!response.ok) throw new Error('History request failed')
        const { balls: history } = await response.json()
        const visibleHistory = history.filter(ball => ball.seq <= through)
        if (controller.signal.aborted) return
        setBalls(previous => mergeRecent(previous, visibleHistory))
        setHistoryStatus('ready')
      } catch {
        if (!controller.signal.aborted) setHistoryStatus('error')
      }
    }

    loadHistory()
    return () => controller.abort()
  }, [snapshot.id, historyRequest])

  function retryHistory() {
    setHistoryStatus('loading')
    setHistoryRequest(request => ({ ...request }))
  }

  return (
    <>
      <section className="scorecard" aria-label="Match score">
        <div className="scorecard-meta">
          <p className="innings">Round {match.roundId} <span aria-hidden="true">/</span> Innings {match.innings}</p>
          <p className="connection" role="status">{connection}</p>
        </div>
        <p className="score" aria-label={match.runs + ' runs, ' + match.wickets + ' wickets'}>
          {match.runs}<span>/{match.wickets}</span>
        </p>
        <dl className="stats">
          <div><dt>Overs</dt><dd>{match.overs}</dd></div>
          <div><dt>Run rate</dt><dd>{match.runRate.toFixed(2)}</dd></div>
          {match.targetRuns != null && <div><dt>Target</dt><dd>{match.targetRuns}</dd></div>}
        </dl>
      </section>
      <nav className="match-nav" aria-label="Match sections">
        <a href="#recent-heading">Feed</a>
        {match.predictionTarget && <a href="#predict-heading">Predict</a>}
        <a href="#leaderboard-heading">Leaders</a>
        <a href="#chat-heading">Chat</a>
        <a href="#ask-heading">Ask</a>
      </nav>
      <RecentDeliveries balls={balls} commentaries={commentaries} status={historyStatus} onRetry={retryHistory} />
      {match.predictionTarget && (
        <PredictionPanel key={account?.user.id ?? 'guest'} matchId={match.id} target={match.predictionTarget}
          account={account} connected={connection === 'Connected'} />
      )}
      <Leaderboard matchId={match.id} refreshSeq={leaderboardSeq} />
      <MatchChat matchId={match.id} account={account} connection={connection} messages={messages} onMessages={setMessages} />
      <AskMatch key={match.id} matchId={match.id} />
    </>
  )
}

function Scoreboard() {
  const [account, setAccount] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [view, setView] = useState({ status: 'loading' })

  useEffect(() => {
    const controller = new AbortController()

    async function loadMatch() {
      try {
        const response = await fetch('/api/matches', { signal: controller.signal })
        if (!response.ok) throw new Error('Match request failed')
        const { matches } = await response.json()
        const match = matches.find(item => item.id === 'demo')
        if (!controller.signal.aborted) setView(match ? { status: 'ready', match } : { status: 'empty' })
      } catch {
        if (!controller.signal.aborted) setView({ status: 'error' })
      }
    }

    loadMatch()
    return () => controller.abort()
  }, [attempt])

  const retry = useCallback(() => {
    setView({ status: 'loading' })
    setAttempt(value => value + 1)
  }, [])

  const { match, status } = view
  return (
    <>
      <header className="site-header"><div className="shell">Krikbuzz <span>Live</span></div></header>
      <main className="shell">
        <h1>Demo match</h1>
        <FanAccount account={account} onAccount={setAccount} />
        {status === 'loading' && <p role="status">Loading score...</p>}
        {status === 'error' && (
          <div><p role="alert">Couldn't load the score.</p><button onClick={retry}>Try again</button></div>
        )}
        {status === 'empty' && (
          <div><p role="status">The demo match is unavailable.</p><button onClick={retry}>Try again</button></div>
        )}
        {match && <LiveScorecard snapshot={match} onReset={retry} account={account} />}
      </main>
    </>
  )
}

createRoot(document.getElementById('root')).render(<Scoreboard />)
