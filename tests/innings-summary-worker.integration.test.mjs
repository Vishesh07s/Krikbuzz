import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { pool } from '../server/src/db.js'
import { recordDelivery } from '../server/src/deliveries.js'
import { startInningsSummaryWorker } from '../server/src/innings-summary-worker.js'

test('the final delivery queues one recap that survives innings rotation and worker restart', async t => {
  const client = await pool.connect()
  const providerStarted = Promise.withResolvers()
  const providerResponse = Promise.withResolvers()
  let stop
  t.after(async () => {
    providerResponse.resolve(new Response(null, { status: 503 }))
    await stop?.()
    client.release(true)
    await pool.end()
  })

  for (const table of ['matches', 'balls', 'predictions', 'gemini_requests']) {
    await client.query('CREATE TEMP TABLE ' + table + ' (LIKE public.' + table + ' INCLUDING ALL)')
  }
  const migration = await readFile(new URL('../server/db/migrations/011_innings_summaries.sql', import.meta.url), 'utf8')
  await client.query(migration.replace('CREATE TABLE', 'CREATE TEMP TABLE'))
  await client.query("INSERT INTO pg_temp.matches (id, innings, target_runs) VALUES ('demo', 2, 5)")

  const isolated = { connect: async () => ({ query: client.query.bind(client), release() {} }) }
  const wide = { striker: 'Dev', bowler: 'Sam', extras: 1, batterRuns: 0, isLegal: false, isWicket: false }
  const four = { ...wide, extras: 0, batterRuns: 4, isLegal: true }
  const jobs = async () => (await client.query('SELECT * FROM pg_temp.innings_summaries')).rows
  await recordDelivery(isolated, 'demo', wide)
  assert.deepEqual(await jobs(), [])
  const final = await recordDelivery(isolated, 'demo', four)
  const [queued] = await jobs()
  assert.deepEqual([queued.round_id, queued.innings, queued.final_seq, queued.target_runs, queued.recap],
    [1, 2, final.seq, 5, null])

  let calls = 0
  const start = (isPrimary = () => true) => startInningsSummaryWorker(client, isPrimary, {
    intervalMs: 60000,
    providerOptions: {
      key: 'test',
      request: async () => {
        calls++
        providerStarted.resolve()
        return providerResponse.promise
      }
    }
  })
  await start(() => false)()
  assert.equal(calls, 0)

  // Emulate an interrupted worker whose claim has not expired yet.
  await client.query("UPDATE pg_temp.innings_summaries SET attempts = 1, due_at = now() + interval '30 seconds'")
  await start()()
  assert.equal(calls, 0)
  await client.query("UPDATE pg_temp.innings_summaries SET due_at = now() - interval '1 second'")

  stop = start()
  await Promise.race([
    providerStarted.promise,
    wait(2000, null, { ref: false }).then(() => assert.fail('Summary provider was never called'))
  ])
  const next = await recordDelivery(isolated, 'demo', four, { loopDemo: true })
  assert.deepEqual([next.roundId, next.innings, next.seq], [2, 1, final.seq + 1])
  await start()()
  assert.equal(calls, 1)
  assert.equal((await jobs())[0].recap, null)

  providerResponse.resolve(Response.json({ candidates: [{
    finishReason: 'STOP', content: { parts: [{ text: '{"choice":"batting"}' }] }
  }] }))
  await stop()
  await start()()
  assert.equal(calls, 1)
  const [saved] = await jobs()
  assert.equal(saved.due_at, null)
  assert.equal(saved.attempts, 2)
  assert.equal(saved.recap.source, 'ai')
  assert.match(saved.recap.text, /5\/0 in 0\.1 overs/)
  assert.equal(saved.recap.highlights.length, 3)
})
