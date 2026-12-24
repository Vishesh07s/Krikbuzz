import test from 'node:test'
import assert from 'node:assert/strict'
import { pool } from '../server/src/db.js'

test('Gemini counts all features in a rolling minute and keeps distinct daily caps', async t => {
  const db = await pool.connect()
  t.after(async () => {
    db.release(true)
    await pool.end()
  })
  await db.query('CREATE TEMP TABLE gemini_requests (LIKE public.gemini_requests INCLUDING ALL)')
  const reserve = async feature => {
    const { rows } = await db.query('SELECT reserve_gemini($1) AS allowed', [feature])
    return rows[0].allowed
  }
  for (let i = 0; i < 15; i++) {
    assert.equal(await reserve(['ask', 'chat', 'commentary'][i % 3]), true)
  }
  for (const feature of ['ask', 'chat', 'commentary']) assert.equal(await reserve(feature), false)
  await db.query("UPDATE pg_temp.gemini_requests SET reserved_at = now() - interval '61 seconds'")
  assert.equal(await reserve('chat'), true)
  await db.query("UPDATE pg_temp.gemini_requests SET reserved_at = now() - interval '2 days'")
  for (const [feature, cap] of [['ask', 150], ['chat', 250], ['commentary', 50]]) {
    await db.query(
      `INSERT INTO pg_temp.gemini_requests
       SELECT $1, date_trunc('day', now(), 'America/Los_Angeles') FROM generate_series(1,$2::int)`,
      [feature, cap - 1]
    )
    assert.equal(await reserve(feature), true)
    assert.equal(await reserve(feature), false)
  }
  assert.equal(await reserve('unknown'), false)
})
