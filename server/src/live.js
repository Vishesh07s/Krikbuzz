import { readBalls } from './matches.js'
import { WebSocket, WebSocketServer } from 'ws'

function validSubscription({ req, origin }) {
  try {
    if (origin && new URL(origin).host !== req.headers.host) return false
    const { searchParams } = new URL(req.url, 'http://localhost')
    const id = searchParams.get('matchId')
    const since = searchParams.get('since') ?? '0'
    return searchParams.getAll('matchId').length === 1 && Boolean(id?.trim()) &&
      searchParams.getAll('since').length <= 1 && /^\d+$/.test(since) && Number(since) <= 2147483647
  } catch {
    return false
  }
}

function sendBall(socket, seq, message) {
  if (socket.readyState !== WebSocket.OPEN) return false
  if (seq <= socket.lastSeq) return true
  if (seq !== socket.lastSeq + 1 || socket.bufferedAmount > 256 * 1024) {
    socket.terminate()
    return false
  }
  socket.send(message)
  socket.lastSeq = seq
  return true
}

async function replay(socket, db) {
  const { matchId } = socket
  const { rows: [match] } = await db.query('SELECT last_seq FROM matches WHERE id = $1', [matchId])
  if (!match || socket.lastSeq > match.last_seq) {
    socket.close(1008, 'Unknown match or invalid cursor')
    return
  }

  // Limit each query to 128 sequence numbers, even after a long disconnect.
  while (socket.lastSeq < match.last_seq && socket.readyState === WebSocket.OPEN) {
    const through = Math.min(socket.lastSeq + 128, match.last_seq)
    const balls = await readBalls(db, matchId, socket.lastSeq, through)
    for (const ball of balls) {
      const message = JSON.stringify({ type: 'ball', matchId, ...ball })
      if (!sendBall(socket, ball.seq, message)) return
    }
    if (socket.lastSeq !== through) return socket.terminate()
  }

  // No await here: a live publish cannot interleave with the handoff.
  for (const [seq, message] of [...socket.pending].sort(([a], [b]) => a - b)) {
    if (!sendBall(socket, seq, message)) return
  }
  socket.pending = null
}

export function attachLiveFeed(server, db, { canSubscribe = () => true, publishFrame } = {}) {
  const sockets = new WebSocketServer({
    server, path: '/ws', maxPayload: 1024, verifyClient: validSubscription
  })

  sockets.on('connection', (socket, req) => {
    const { searchParams } = new URL(req.url, 'http://localhost')
    socket.matchId = searchParams.get('matchId')
    socket.lastSeq = Number(searchParams.get('since') ?? 0)
    socket.on('error', () => socket.terminate())
    if (!canSubscribe()) {
      socket.close(1013, 'Live feed is starting')
      return
    }
    socket.pending = new Map()
    replay(socket, db).catch(() => socket.close(1011, 'Replay failed'))
  })

  function broadcastBall(ball) {
    const message = JSON.stringify(ball)
    for (const socket of sockets.clients) {
      if (socket.readyState !== WebSocket.OPEN || socket.matchId !== ball.matchId) continue
      if (ball.seq <= socket.lastSeq) continue
      if (socket.pending) {
        if (!socket.pending.has(ball.seq)) socket.pending.set(ball.seq, message)
        if (socket.pending.size > 128) socket.terminate()
      } else {
        sendBall(socket, ball.seq, message)
      }
    }
  }

  function broadcastMatchFrame(payload) {
    const frame = JSON.stringify(payload)
    for (const socket of sockets.clients) {
      if (socket.readyState !== WebSocket.OPEN || socket.matchId !== payload.matchId) continue
      if (socket.bufferedAmount > 256 * 1024) {
        socket.terminate()
      } else {
        socket.send(frame)
      }
    }
  }

  function receiveFrame(frame) {
    if (typeof frame?.matchId !== 'string') return
    if (frame.type === 'ball' && Number.isSafeInteger(frame.seq)) broadcastBall(frame)
    else if (frame.type === 'chat' || frame.type === 'commentary') broadcastMatchFrame(frame)
  }

  const publish = publishFrame ?? receiveFrame

  function publishBall(ball) {
    publish({ ...ball, emittedAtMs: Date.now() })
  }

  function publishChat(matchId, message) {
    publish({ matchId, type: 'chat', message })
  }

  function publishCommentary(matchId, seq, { source, text }) {
    publish({ matchId, type: 'commentary', seq, source, text })
  }

  function disconnectClients() {
    for (const socket of sockets.clients) socket.terminate()
  }

  return { publishBall, publishChat, publishCommentary, receiveFrame, disconnectClients }
}
