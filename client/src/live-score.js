import { formatOvers, runRate } from '../../server/src/scoring.js'
import { predictionTarget } from '../../server/src/prediction-target.js'

export function appendToOver(current, ball) {
  const { seq, roundId, innings, over, batterRuns, extras, isLegal, isWicket, extraType } = ball
  const sameOver = current?.roundId === roundId && current.innings === innings && current.over === over
  const deliveries = sameOver ? current.deliveries : []
  if (sameOver && seq <= deliveries.at(-1)?.seq) return current
  return { roundId, innings, over, deliveries: [...deliveries, { seq, batterRuns, extras, isLegal, isWicket, extraType }] }
}

export function subscribeToScore(snapshot, { onScore, onStatus, onReset, onChat, onCommentary }) {
  let current = snapshot
  let socket
  let reconnectTimer
  let retryDelay = 500
  let stopped = false

  function connect() {
    const url = new URL('/ws', window.location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('matchId', current.id)
    url.searchParams.set('since', String(current.lastSeq))
    const connection = new WebSocket(url)
    socket = connection

    connection.addEventListener('open', () => {
      if (!stopped) onStatus('Connected', current.lastSeq)
    })

    connection.addEventListener('message', ({ data }) => {
      if (stopped || connection.readyState !== WebSocket.OPEN) return
      let ball
      try {
        ball = JSON.parse(data)
      } catch {
        return
      }
      if (ball?.matchId !== current.id) return
      if (ball.type === 'chat') {
        onChat?.(ball.message)
        return
      }
      if (!Number.isSafeInteger(ball.seq)) return
      if (ball.type === 'commentary') {
        if (typeof ball.text === 'string' && ['ai', 'fallback'].includes(ball.source)) {
          onCommentary?.({ seq: ball.seq, commentary: ball.text, commentarySource: ball.source })
        }
        return
      }
      if (ball.type !== 'ball') return
      if (ball.seq <= current.lastSeq) return
      if (ball.seq !== current.lastSeq + 1) {
        onStatus('Reconnecting')
        connection.close()
        return
      }

      // The preceding ball gives the first innings total even during replay.
      let targetRuns = current.targetRuns
      if (ball.innings === 1) targetRuns = null
      else if (current.innings === 1) targetRuns = current.runs + 1

      current = {
        ...current,
        roundId: ball.roundId,
        innings: ball.innings,
        lastSeq: ball.seq,
        thisOver: appendToOver(current.thisOver, ball),
        nextPlayers: ball.nextPlayers ?? null,
        predictionTarget: predictionTarget({
          round_id: ball.roundId,
          innings: ball.innings,
          runs: ball.runs,
          wickets: ball.wickets,
          legal_balls: ball.legalBalls,
          target_runs: targetRuns
        }, ball.over),
        targetRuns,
        runs: ball.runs,
        wickets: ball.wickets,
        legalBalls: ball.legalBalls,
        overs: formatOvers(ball.legalBalls),
        runRate: runRate(ball.runs, ball.legalBalls)
      }
      retryDelay = 500
      onScore(current, ball)
    })

    connection.addEventListener('close', event => {
      if (stopped) return
      if (event.code === 1008) {
        onReset()
        return
      }

      onStatus('Reconnecting')
      reconnectTimer = setTimeout(connect, retryDelay)
      retryDelay = Math.min(retryDelay * 2, 8000)
    })
  }

  connect()
  return () => {
    stopped = true
    clearTimeout(reconnectTimer)
    socket?.close()
  }
}
