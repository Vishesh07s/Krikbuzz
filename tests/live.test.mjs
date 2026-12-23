import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { WebSocket } from 'ws'
import { attachLiveFeed } from '../server/src/live.js'

test('50 subscribers get ordered live balls for their own match', { timeout: 8000 }, async t => {
  const server = createServer()
  const { publishBall: publish, publishCommentary } = attachLiveFeed(server, {
    query: async () => ({ rows: [{ last_seq: 7 }] })
  })
  const clients = []
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const base = 'ws://127.0.0.1:' + server.address().port + '/ws?matchId='
    const inboxes = Array.from({ length: 51 }, () => [])
    await Promise.all(inboxes.map(async (inbox, i) => {
      const socket = new WebSocket(base + (i === 50 ? 'other' : 'demo') + '&since=7')
      clients.push(socket)
      socket.on('message', data => inbox.push({ ...JSON.parse(data), received: Date.now() }))
      await once(socket, 'open')
    }))
    const received = clients.map(socket => once(socket, 'message'))
    for (const seq of [7, 8, 8, 9]) publish({ type: 'ball', matchId: 'demo', seq })
    publish({ type: 'ball', matchId: 'other', seq: 8 })
    await Promise.all(received)
    for (let i = 0; i < 50; i++) {
      if (inboxes[i].length < 2) await once(clients[i], 'message')
      assert.deepEqual(inboxes[i].map(ball => ball.seq), [8, 9])
    }
    assert.deepEqual(inboxes[50].map(ball => ball.matchId), ['other'])
    const maxAge = Math.max(...inboxes.flat().map(ball => ball.received - ball.emittedAtMs))
    t.diagnostic('Local max age: ' + maxAge + ' ms')
    assert.ok(maxAge >= 0 && maxAge <= 1000)

    const commentary = { type: 'commentary', matchId: 'demo', seq: 8, source: 'ai', text: 'Dot ball.' }
    const nextBalls = clients.map(socket => new Promise(resolve => {
      function onMessage(data) {
        if (JSON.parse(data).type !== 'ball') return
        socket.off('message', onMessage)
        resolve()
      }
      socket.on('message', onMessage)
    }))
    publishCommentary('demo', 8, commentary)
    publish({ type: 'ball', matchId: 'demo', seq: 10 })
    publish({ type: 'ball', matchId: 'other', seq: 9 })
    await Promise.all(nextBalls)
    for (const inbox of inboxes.slice(0, 50)) {
      const { received, ...frame } = inbox.at(-2)
      assert.deepEqual(frame, commentary)
      assert.equal(inbox.at(-1).seq, 10)
    }
    assert.deepEqual(inboxes[50].map(frame => frame.type), ['ball', 'ball'])
  } finally {
    for (const socket of clients) socket.terminate()
    server.close()
  }
})

test('reconnect replays through the cutoff, then drains buffered balls exactly once', { timeout: 5000 }, async () => {
  const server = createServer()
  const cutoff = Promise.withResolvers()
  const history = Promise.withResolvers()
  const reading = Promise.withResolvers()
  const { publishBall: publish } = attachLiveFeed(server, {
    query(sql, params) {
      if (sql.includes('FROM matches')) return cutoff.promise
      reading.resolve(params)
      return history.promise
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const socket = new WebSocket('ws://127.0.0.1:' + server.address().port + '/ws?matchId=demo&since=100')
  const received = []
  const emit = seq => publish({ type: 'ball', matchId: 'demo', seq })
  try {
    socket.on('message', data => {
      const ball = JSON.parse(data)
      received.push(ball)
      if (ball.seq === 105) emit(106)
      if (ball.seq === 106) socket.close()
    })
    await once(socket, 'open')
    emit(103)
    cutoff.resolve({ rows: [{ last_seq: 103 }] })
    assert.deepEqual(await reading.promise, ['demo', 100, 103])
    for (const seq of [105, 104, 104]) emit(seq)
    history.resolve({ rows: [
      { seq: 101, commentary: 'One run.', commentarySource: 'fallback' },
      { seq: 102 },
      { seq: 103 }
    ] })
    await once(socket, 'close')
    assert.deepEqual(received.map(ball => ball.seq), [101, 102, 103, 104, 105, 106])
    assert.ok(received.every(ball => ball.matchId === 'demo' && ball.type === 'ball'))
    assert.equal(received[0].commentary, 'One run.')
    assert.equal(received[0].commentarySource, 'fallback')
    assert.ok(received.slice(0, 3).every(ball => ball.emittedAtMs === undefined))
    assert.ok(received.slice(3).every(ball => Number.isFinite(ball.emittedAtMs)))
  } finally {
    socket.terminate()
    server.close()
  }
})
