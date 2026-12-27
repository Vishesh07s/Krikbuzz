import React, { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { subscribeToScore } from './live-score.js'
import { mergeRecent, recentLimit, RecentDeliveries, ThisOver } from './recent-deliveries.jsx'
import { Leaderboard } from './leaderboard.jsx'
import { InningsRecap } from './innings-recap.jsx'
import { AskMatch } from './ask-match.jsx'
import { MatchChat, mergeChat } from './match-chat.jsx'
import { FanAccount } from './fan-account.jsx'
import { PredictionPanel } from './prediction-panel.jsx'
import { inningsComplete, overSettled } from '../../server/src/scoring.js'
import { saveScore, readScore } from './offline-score.js'
import rcbBadge from './team-badges/rcb.svg'
import pbksBadge from './team-badges/pbks.svg'
import './scoreboard.css'

const teams = [
  { name: 'Royal Challengers Bengaluru', short: 'RCB', badge: rcbBadge },
  { name: 'Punjab Kings', short: 'PBKS', badge: pbksBadge }
]

function MatchTeam({ team, batting }) {
  return (
    <div className="match-team">
      <img src={team.badge} width="54" height="54" alt="" />
      <div>
        <strong aria-hidden="true">{team.short}</strong>
        <span>{team.name}</span>
        {batting && <span className="batting-tag">Batting</span>}
      </div>
    </div>
  )
}

function MatchScore({ match, connection }) {
  return (
    <section className="scorecard" aria-label="Match score">
      <div className="scorecard-meta">
        <p className="innings">Round {match.roundId} <span aria-hidden="true">/</span> Innings {match.innings}</p>
        <p className={connection === 'Connected' ? 'live-badge' : 'connection'} role="status">
          {connection === 'Connected' ? 'LIVE' : connection}
        </p>
      </div>
      <div className="match-identity">
        <MatchTeam team={teams[0]} batting={match.innings === 1} />
        <p className="score" aria-label={match.runs + ' runs, ' + match.wickets + ' wickets'}>
          {match.runs}<span>/{match.wickets}</span>
        </p>
        <MatchTeam team={teams[1]} batting={match.innings === 2} />
      </div>
      <dl className="stats">
        <div><dt>Overs</dt><dd>{match.overs}</dd></div>
        <div><dt>Run rate</dt><dd>{match.runRate.toFixed(2)}</dd></div>
        {match.targetRuns != null && <div><dt>Target</dt><dd>{match.targetRuns}</dd></div>}
      </dl>
      {match.nextPlayers ? (
        <dl className="player-details" aria-label="Players for the next ball">
          <div><dt>Striker</dt><dd>{match.nextPlayers.striker}</dd></div>
          <div><dt>Non-striker</dt><dd>{match.nextPlayers.nonStriker}</dd></div>
          <div><dt>Bowler</dt><dd>{match.nextPlayers.bowler}</dd></div>
        </dl>
      ) : connection === 'Connected' && inningsComplete(match) && <p className="innings-break">Innings complete</p>}
      {connection !== 'Offline' && <ThisOver over={match.thisOver} />}
    </section>
  )
}

function LiveScorecard({ snapshot, onReset, account }) {
  const [match, setMatch] = useState(snapshot)
  const [connection, setConnection] = useState('Connecting')
  const [balls, setBalls] = useState([])
  const [commentaries, setCommentaries] = useState([])
  const [messages, setMessages] = useState([])
  const [recapSeq, setRecapSeq] = useState(snapshot.lastSeq)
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
      saveScore(next)
      setMatch(next)
      setBalls(previous => mergeRecent(previous, [ball]))
      if (inningsComplete(next)) setRecapSeq(ball.seq)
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
      <MatchScore match={match} connection={connection} />
      <nav className="match-nav" aria-label="Match sections">
        <a href="#recent-heading">Feed</a>
        {match.predictionTarget && <a href="#predict-heading">Predict</a>}
        <a href="#chat-heading">Chat</a>
        <a href="#leaderboard-heading">Leaders</a>
        <a href="#ask-heading">Ask</a>
      </nav>
      <div className="match-content">
        <div className="match-column">
          <RecentDeliveries balls={balls} commentaries={commentaries} status={historyStatus} onRetry={retryHistory} />
          <InningsRecap key={match.id} matchId={match.id} refreshSeq={recapSeq} />
        </div>
        <div className="match-column">
          {match.predictionTarget && (
            <PredictionPanel key={account?.user.id ?? 'guest'} matchId={match.id} target={match.predictionTarget}
              account={account} connected={connection === 'Connected'} settledSeq={leaderboardSeq} />
          )}
          <MatchChat matchId={match.id} account={account} connection={connection} messages={messages} onMessages={setMessages} />
          <Leaderboard matchId={match.id} refreshSeq={leaderboardSeq} />
          <AskMatch key={match.id} matchId={match.id} />
        </div>
      </div>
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
        const response = await fetch('/api/matches', {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
        })
        if (!response.ok) throw new Error('Match request failed')
        const { matches } = await response.json()
        const match = matches.find(item => item.id === 'demo')
        if (controller.signal.aborted) return
        if (match) saveScore(match)
        setView(match ? { status: 'ready', match } : { status: 'empty' })
      } catch {
        if (controller.signal.aborted) return
        const saved = readScore()
        setView(saved ? { status: 'offline', saved } : { status: 'error' })
      }
    }

    loadMatch()
    return () => controller.abort()
  }, [attempt])

  const retry = useCallback(() => {
    setView({ status: 'loading' })
    setAttempt(value => value + 1)
  }, [])

  const { match, status, saved } = view
  useEffect(() => {
    if (view.status !== 'offline') return
    // Network availability can change without an online event.
    const refresh = () => setAttempt(value => value + 1)
    const timer = setTimeout(refresh, 10000)
    window.addEventListener('online', refresh)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('online', refresh)
    }
  }, [view])

  return (
    <>
      <header className="site-header"><div className="shell">Krikbuzz <span>Live</span></div></header>
      <main className="shell">
        <h1>Demo match</h1>
        {status === 'ready' && <FanAccount account={account} onAccount={setAccount} />}
        {saved && (
          <>
            <MatchScore match={saved} connection="Offline" />
            <p>Live score unavailable. Last saved <time dateTime={new Date(saved.savedAt).toISOString()}>
              {new Date(saved.savedAt).toLocaleString()}
            </time></p>
            <button onClick={retry}>Try live score</button>
          </>
        )}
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

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => console.warn('Offline mode unavailable'))
}
