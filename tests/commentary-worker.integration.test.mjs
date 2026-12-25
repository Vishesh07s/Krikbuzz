import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { pool } from '../server/src/db.js'
import { startDemo } from '../server/src/simulator.js'
import { startCommentaryWorker } from '../server/src/commentary-worker.js'
import { readBalls } from '../server/src/matches.js'

test('pending AI allows another ball, retries survive restart and crashed leases expire', async t => {
  const client = await pool.connect()
  const slow = Promise.withResolvers()
  const started = Promise.withResolvers()
  const events = []
  let stop
  let demo
  t.after(async () => {
    slow.resolve()
    await demo?.stop()
    await stop?.()
    client.release(true)
    await pool.end()
  })
  await client.query('CREATE TEMP TABLE matches (LIKE public.matches INCLUDING ALL)')
  await client.query('CREATE TEMP TABLE balls (LIKE public.balls INCLUDING ALL)')
  await client.query("INSERT INTO pg_temp.matches (id) VALUES ('demo')")
  demo = startDemo({ connect: async () => ({ query: client.query.bind(client), release() {} }) },
    { intervalMs: 60000, onBall: ball => events.push(ball.seq) })
  for (let i = 0; !events.length && i < 100; i++) await wait(10)
  assert.deepEqual(events, [1])

  const attempts = []
  const commentaryEvents = []
  async function generate(ball) {
    attempts.push([ball.seq, ball.attempt])
    if (ball.seq === 1) {
      started.resolve()
      await slow.promise
      return { source: 'ai', text: 'Controlled response' }
    }
    throw new Error('Provider unavailable')
  }
  const run = () => startCommentaryWorker(client, () => true, {
    generate,
    intervalMs: 60000,
    onCommentary: (matchId, seq, line) => commentaryEvents.push({ matchId, seq, ...line })
  })
  stop = run()
  await Promise.race([started.promise, wait(2000, null, { ref: false }).then(() => assert.fail('No AI request'))])
  await demo.simulate()
  assert.deepEqual(events, [1, 2])
  slow.resolve()
  await stop()

  await run()()
  const { rows } = await client.query('SELECT commentary_due > now() AS delayed FROM pg_temp.balls WHERE seq = 2')
  assert.equal(rows[0].delayed, true)
  assert.deepEqual(commentaryEvents.map(event => event.seq), [1])
  await client.query('UPDATE pg_temp.balls SET commentary_due = now() WHERE seq = 2')
  await run()()
  assert.deepEqual(attempts, [[1, 1], [2, 1], [2, 2]])
  await demo.simulate()
  await client.query("UPDATE pg_temp.balls SET commentary_due = now() + interval '15 seconds', commentary_attempts = 1 WHERE seq = 3")
  await run()()
  assert.equal(attempts.length, 3)
  await client.query("UPDATE pg_temp.balls SET commentary_due = now() WHERE seq = 3")
  await run()()
  assert.deepEqual(attempts.at(-1), [3, 2])
  const history = await readBalls(client, 'demo', 0)
  assert.deepEqual(history.map(ball => ball.commentarySource), ['ai', 'fallback', 'fallback'])
  assert.deepEqual(commentaryEvents, history.map(ball => ({
    matchId: 'demo', seq: ball.seq, source: ball.commentarySource, text: ball.commentary
  })))
})
