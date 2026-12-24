import assert from 'node:assert/strict'
import { once, EventEmitter } from 'node:events'
import test from 'node:test'
import { pool } from '../server/src/db.js'
import { startDemo } from '../server/src/simulator.js'

test('demo publishes only committed deliveries and reuses a rolled-back sequence', async t => {
  let client
  let stop
  try {
    client = await pool.connect()
    await client.query('CREATE TEMP TABLE matches (LIKE public.matches INCLUDING ALL)')
    await client.query('CREATE TEMP TABLE balls (LIKE public.balls INCLUDING ALL)')
    await client.query('CREATE TEMP TABLE predictions (LIKE public.predictions INCLUDING ALL)')
    await client.query("INSERT INTO pg_temp.matches (id) VALUES ('demo')")

    let commitAttempts = 0
    const events = new EventEmitter()
    const errorLog = t.mock.method(console, 'error', () => {})
    const isolatedPool = {
      async connect() {
        return {
          async query(sql, params) {
            if (sql === 'COMMIT' && ++commitAttempts === 1) {
              throw new Error('Simulated commit failure')
            }
            return client.query(sql, params)
          },
          release() {}
        }
      }
    }

    const published = once(events, 'ball', { signal: AbortSignal.timeout(3000) })
    const simulator = startDemo(isolatedPool, {
      intervalMs: 10,
      onBall(ball) {
        stop()
        events.emit('ball', ball)
      }
    })

    stop = simulator.stop
    const [ball] = await published
    assert.equal(commitAttempts, 2)
    assert.equal(errorLog.mock.callCount(), 1)
    assert.deepEqual([ball.type, ball.matchId, ball.seq], ['ball', 'demo', 1])
    const { rows } = await client.query('SELECT seq, total_runs FROM pg_temp.balls')
    assert.deepEqual(rows, [{ seq: ball.seq, total_runs: ball.runs }])
  } finally {
    stop?.()
    client?.release()
    await pool.end()
  }
})
