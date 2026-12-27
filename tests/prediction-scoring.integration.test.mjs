import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import jwt from 'jsonwebtoken'
import { predictionsRouter } from '../server/src/predictions.js'
import { matchesRouter } from '../server/src/matches.js'
import test from 'node:test'
import { pool } from '../server/src/db.js'
import { recordDelivery } from '../server/src/deliveries.js'
import { bucketForRuns, settleOver } from '../server/src/prediction-scoring.js'

test('prediction run buckets include both endpoints', () => {
  assert.deepEqual([0, 5, 6, 10, 11].map(bucketForRuns), ['0-5', '0-5', '6-10', '6-10', '11+'])
})

test('delivery settles only the completed or innings-ending over', async () => {
  let client
  let http
  try {
    client = await pool.connect()
    await client.query('CREATE TEMP TABLE matches (LIKE public.matches INCLUDING ALL)')
    await client.query('CREATE TEMP TABLE balls (LIKE public.balls INCLUDING ALL)')
    const summaries = await readFile(new URL('../server/db/migrations/011_innings_summaries.sql', import.meta.url), 'utf8')
    await client.query(summaries.replace('CREATE TABLE', 'CREATE TEMP TABLE'))
    await client.query('CREATE TEMP TABLE predictions (LIKE public.predictions INCLUDING ALL)')
    await client.query("INSERT INTO pg_temp.matches(id) VALUES ('full'), ('partial')")
    for (const matchId of ['full', 'partial']) {
      await client.query(
        `INSERT INTO pg_temp.predictions (match_id, round_id, innings, over, user_id, bucket)
         VALUES ($1,1,1,1,1,'0-5'), ($1,1,1,1,2,'6-10'), ($1,1,1,1,3,'11+'), ($1,2,1,1,1,'0-5')`,
        [matchId]
      )
    }

    const isolated = {
      async connect() {
        return { query: client.query.bind(client), release() {} }
      }
    }
    const dot = { striker: 'Asha', bowler: 'Diya', batterRuns: 0, extras: 0, isLegal: true, isWicket: false }
    const points = async matchId => {
      const { rows } = await client.query(
        'SELECT points FROM pg_temp.predictions WHERE match_id = $1 ORDER BY round_id, user_id', [matchId]
      )
      return rows.map(row => row.points)
    }
    await recordDelivery(isolated, 'full', { ...dot, extras: 1, isLegal: false })
    for (let i = 0; i < 5; i++) await recordDelivery(isolated, 'full', { ...dot, batterRuns: 1 })
    assert.deepEqual(await points('full'), [null, null, null, null])
    await recordDelivery(isolated, 'full', dot)
    assert.deepEqual(await points('full'), [3, 10, 3, null])
    assert.equal(await settleOver(client, 'full', { roundId: 1, innings: 1, over: 1 }), 0)

    await client.query("UPDATE pg_temp.matches SET wickets = 9 WHERE id = 'partial'")
    await recordDelivery(isolated, 'partial', { ...dot, batterRuns: 6 })
    await recordDelivery(isolated, 'partial', { ...dot, batterRuns: 6 })
    await recordDelivery(isolated, 'partial', { ...dot, isWicket: true })
    assert.deepEqual(await points('partial'), [0, 3, 10, null])

    const secret = 'prediction-test-secret-that-is-long-enough'
    const app = express()
    app.use('/api/matches', matchesRouter(client), predictionsRouter(client, secret))
    http = app.listen(0, '127.0.0.1')
    await once(http, 'listening')
    const origin = 'http://127.0.0.1:' + http.address().port
    const result = (match, id) => fetch(origin + '/api/matches/' + match + '/predictions/me', id == null ? {} : {
      headers: { Authorization: 'Bearer ' + jwt.sign({ role: 'fan' }, secret, { subject: String(id), expiresIn: '1m', algorithm: 'HS256' }) }
    })
    assert.equal((await result('full')).status, 401)
    assert.deepEqual(await (await result('full', 90)).json(), { latestResult: null })
    const cases = [['full', 2, '6-10', 6, '6-10', 10, 'correct'],
      ['full', 1, '0-5', 6, '6-10', 3, 'adjacent'],
      ['partial', 1, '0-5', 12, '11+', 0, 'incorrect']]
    for (const [match, userId, predictedBucket, actualRuns, actualBucket, earned, outcome] of cases) {
      const httpResult = await result(match, userId)
      assert.equal(httpResult.status, 200)
      assert.deepEqual((await httpResult.json()).latestResult, {
        roundId: 1, innings: 1, over: 1, predictedBucket, actualRuns, actualBucket, points: earned, result: outcome
      })
    }
    const { matches } = await (await fetch(origin + '/api/matches')).json()
    const over = matches.find(match => match.id === 'full').thisOver
    assert.equal(over.over, 1)
    assert.deepEqual(over.deliveries.map(ball => ball.seq), [1, 2, 3, 4, 5, 6, 7])
    assert.equal(over.deliveries[0].isLegal, false)
    assert.equal(over.deliveries[0].extras, 1)
  } finally {
    http?.close()
    client?.release()
    await pool.end()
  }
})
