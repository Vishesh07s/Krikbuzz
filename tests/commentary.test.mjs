import test from 'node:test'
import assert from 'node:assert/strict'
import { pool } from '../server/src/db.js'
import { createCommentaryGenerator } from '../server/src/commentary.js'

const ball = { bowler: 'Diya', striker: 'Asha', batterRuns: 6, extras: 0, isWicket: false, runs: 27, wickets: 1 }
const dot = { ...ball, batterRuns: 0 }

async function isolatedDb(t) {
  const db = await pool.connect()
  t.after(() => db.release(true))
  await db.query('CREATE TEMP TABLE commentary_templates (LIKE public.commentary_templates INCLUDING ALL)')
  await db.query('CREATE TEMP TABLE gemini_requests (LIKE public.gemini_requests INCLUDING ALL)')
  return db
}

test.after(() => pool.end())

function reply(choice, finishReason = 'STOP') {
  const parts = [{ text: JSON.stringify({ choice }) }]
  return Response.json({ candidates: [{ finishReason, content: { parts } }] })
}

test('overlapping deliveries share one choice and restarted workers render current facts', async t => {
  const db = await isolatedDb(t)
  let calls = 0
  const request = async (_, init) => {
    calls++
    assert.ok(init.signal instanceof AbortSignal)
    const input = JSON.parse(init.body).contents[0].parts[0].text
    assert.doesNotMatch(input, /private|Asha|Diya|27\/1/)
    return reply('action')
  }
  const generate = createCommentaryGenerator(db, { key: 'test', request })
  const other = { ...ball, striker: 'Tara', runs: 71, wickets: 3 }
  const [first, second] = await Promise.all([generate({ ...ball, chat: 'private' }), generate(other)])
  assert.deepEqual(first, { source: 'ai', text: '6 runs for Asha - the score is 27/1.' })
  assert.deepEqual(second, { source: 'ai', text: '6 runs for Tara - the score is 71/3.' })
  const restarted = createCommentaryGenerator(db, { key: '', request })
  assert.deepEqual(await restarted(other), second)
  assert.equal(calls, 1)
  assert.equal((await db.query('SELECT count(*)::int AS attempts FROM pg_temp.gemini_requests')).rows[0].attempts, 1)
})

test('invented scores, inherited keys and incomplete responses never enter the cache', async t => {
  const db = await isolatedDb(t)
  for (const choice of ['99/0', 'constructor', ['action']]) {
    const generate = createCommentaryGenerator(db, { key: 'test', request: async () => reply(choice) })
    await assert.rejects(generate(ball), /Invalid classification/)
  }
  const generate = createCommentaryGenerator(db, { key: 'test', request: async () => reply('score', 'MAX_TOKENS') })
  await assert.rejects(generate(ball), /Incomplete/)
  assert.equal((await db.query('SELECT choice FROM pg_temp.commentary_templates')).rowCount, 0)
})

test('missing key labels fallback for dots, extras and wickets', async t => {
  const db = await isolatedDb(t)
  const generate = createCommentaryGenerator(db, { key: '' })
  for (const [fields, expected] of [[{}, /Dot ball/], [{ extras: 1 }, /1 extra/], [{ isWicket: true }, /Wicket!/]]) {
    const line = await generate({ ...dot, ...fields })
    assert.equal(line.source, 'fallback')
    assert.match(line.text, expected)
  }
})

test('a failed request uses the final daily slot and a new worker falls back on cache misses', async t => {
  const db = await isolatedDb(t)
  await db.query("INSERT INTO pg_temp.gemini_requests SELECT 'commentary', date_trunc('day', now(), 'America/Los_Angeles') FROM generate_series(1,49)")
  let calls = 0
  const request = async () => {
    calls++
    return new Response(null, { status: 429 })
  }
  const start = () => createCommentaryGenerator(db, { key: 'test', request })
  await assert.rejects(start()(ball), /request failed/)
  assert.equal((await start()(ball)).source, 'fallback')
  assert.equal(calls, 1)
})

test('the ninth cold request in one minute falls back while cached styles still work', async t => {
  const db = await isolatedDb(t)
  let calls = 0
  const generate = createCommentaryGenerator(db, { key: 'test', request: async () => {
    calls++
    if (calls === 1) return reply('matchup')
    return new Response(null, { status: 503 })
  } })
  assert.equal((await generate(ball)).source, 'ai')
  for (let i = 0; i < 7; i++) await assert.rejects(generate(dot), /request failed/)
  assert.equal((await generate(dot)).source, 'fallback')
  assert.equal((await generate(ball)).source, 'ai')
  assert.equal(calls, 8)
})
