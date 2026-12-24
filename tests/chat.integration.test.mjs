import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import express from 'express'
import jwt from 'jsonwebtoken'
import { WebSocket } from 'ws'
import { attachLiveFeed } from '../server/src/live.js'
import { pool } from '../server/src/db.js'
import { chatRouter } from '../server/src/chat.js'
import { moderateChat } from '../server/src/moderation.js'

test('chat checks moderation before persistence and limits concurrent fan requests', async () => {
  const client = await pool.connect()
  let server
  const sockets = []
  try {
    for (const table of ['matches', 'users', 'chat_messages', 'gemini_requests']) {
      await client.query('CREATE TEMP TABLE ' + table + ' (LIKE public.' + table + ' INCLUDING ALL)')
    }
    await client.query("INSERT INTO pg_temp.matches(id) VALUES ('demo'), ('other')")
    await client.query("INSERT INTO pg_temp.users(email,name,password_hash) VALUES ('a@example.test','Fan','test')")
    const secret = 'test-only-chat-secret-32-characters'
    let time = 0
    const request = async (url, options) => {
      const input = JSON.parse(options.body).contents[0].parts[0].text
      if (input === 'timeout') throw new DOMException('Timed out', 'TimeoutError')
      if (input === 'quota') return new Response(null, { status: 429 })
      if (input === 'safety') return Response.json({ promptFeedback: { blockReason: 'SAFETY' } })
      const decision = input === 'abusive fixture' ? 'block' : 'allow'
      const result = input === 'malformed' ? { decision, extra: true } : { decision }
      const parts = [{ text: JSON.stringify(result) }]
      return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts } }] })
    }
    const app = express()
    // Temporary tables belong to one connection. Queue its queries while HTTP requests race.
    let pending = Promise.resolve()
    const db = {
      query(...args) {
        const result = pending.then(() => client.query(...args))
        pending = result.catch(() => {})
        return result
      }
    }
    let feed
    app.use('/api/matches', chatRouter(db, {
      onMessage: (matchId, message) => feed.publishChat(matchId, message),
      secret, now: () => time, moderate: text => moderateChat(text, { db, key: 'fixture', request })
    }))
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    feed = attachLiveFeed(server, db)
    const inboxes = await Promise.all(['demo', 'demo', 'other'].map(async matchId => {
      const socket = new WebSocket('ws://127.0.0.1:' + server.address().port + '/ws?matchId=' + matchId)
      sockets.push(socket)
      const frames = []
      socket.on('message', raw => frames.push(JSON.parse(raw)))
      await once(socket, 'open')
      return frames
    }))
    const url = 'http://127.0.0.1:' + server.address().port + '/api/matches/demo/chat'
    const send = (text, role = 'fan') => fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: role ? 'Bearer ' + jwt.sign({ role }, secret, { subject: '1', expiresIn: 60 }) : ''
      },
      body: JSON.stringify({ text })
    })
    assert.equal((await send('hello', '')).status, 401)
    assert.equal((await send('hello', 'admin')).status, 403)
    assert.equal((await send('   ')).status, 400)
    assert.equal((await send('abusive fixture')).status, 422)
    assert.equal((await send('safety')).status, 422)
    assert.equal((await send('quota')).status, 503)
    assert.equal((await send('timeout')).status, 503)
    assert.equal((await send('malformed')).status, 503)
    assert.deepEqual(await (await fetch(url)).json(), { messages: [] })
    time = 10000
    const batch = await Promise.all(Array.from({ length: 6 }, () => send('Great shot!')))
    assert.deepEqual(batch.map(r => r.status).sort(), [201, 201, 201, 201, 201, 429])
    assert.equal((await (await fetch(url)).json()).messages.length, 5)
    time = 19999
    assert.equal((await send('early')).status, 429)
    time = 20000
    assert.equal((await send('again')).status, 201)
    await assert.rejects(moderateChat('hello', { key: '' }))
    for (const matchId of ['demo', 'other']) feed.publishBall({ type: 'ball', matchId, seq: 1 })
    const deadline = Date.now() + 1500
    while (inboxes.some(frames => !frames.some(frame => frame.type === 'ball')) && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    const stored = (await (await fetch(url)).json()).messages
    for (const frames of inboxes.slice(0, 2)) {
      assert.deepEqual(frames.filter(frame => frame.type === 'chat').map(frame => frame.message.id).sort(),
        stored.map(message => message.id).sort())
      assert.equal(frames.at(-1)?.seq, 1)
    }
    assert.deepEqual(inboxes[2].map(frame => [frame.type, frame.seq]), [['ball', 1]])
  } finally {
    for (const socket of sockets) socket.terminate()
    server?.close()
    client.release()
    await pool.end()
  }
})
