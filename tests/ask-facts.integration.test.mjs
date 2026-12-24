import assert from 'node:assert/strict'
import test from 'node:test'
import { readTopScorers, readLastCompletedOver } from '../server/src/ask-facts.js'
import { pool } from '../server/src/db.js'

test('Ask facts use the current match and round, include ties and distinguish completed overs', async t => {
  const client = await pool.connect()
  t.after(async () => {
    client.release(true)
    await pool.end()
  })
  await client.query('CREATE TEMP TABLE matches (LIKE public.matches INCLUDING ALL)')
  await client.query('CREATE TEMP TABLE balls (LIKE public.balls INCLUDING ALL)')
  await client.query("INSERT INTO pg_temp.matches (id, round_id) VALUES ('demo', 2), ('other', 2)")

  assert.equal(await readTopScorers(client, 'unknown'), null)
  assert.equal(await readLastCompletedOver(client, 'unknown'), null)
  assert.deepEqual(await readTopScorers(client, 'demo'), { roundId: 2, scorers: [] })
  assert.deepEqual(await readLastCompletedOver(client, 'demo'), { roundId: 2, over: null })

  await client.query(`
    INSERT INTO pg_temp.balls (match_id, seq, round_id, innings, over, striker, bowler,
      batter_runs, extras, is_legal, is_wicket, total_runs, total_wickets, total_legal_balls)
    SELECT match_id, seq, round_id, innings, over, striker, 'Bowler',
      runs, extras, legal, wicket, 0, 0, 0
    FROM (VALUES
      ('demo',  1, 1, 1, 1, 'Previous round', 6, 0, true, false),
      ('demo',  2, 1, 1, 1, 'Previous round', 6, 0, true, false),
      ('other', 1, 2, 1, 1, 'Other match',    6, 0, true, false),
      ('other', 2, 2, 1, 1, 'Other match',    6, 0, true, false),
      ('demo',  3, 2, 1, 1, 'Asha', 4, 0, true, false),
      ('demo',  4, 2, 1, 1, 'Asha', 2, 0, true, false),
      ('demo',  5, 2, 1, 1, 'Tara', 0, 1, false, false),
      ('demo',  6, 2, 1, 1, 'Tara', 0, 0, true, true),
      ('demo',  7, 2, 1, 1, 'Kavya', 0, 0, true, false),
      ('demo',  8, 2, 1, 1, 'Kavya', 0, 0, true, false),
      ('demo',  9, 2, 1, 1, 'Kavya', 0, 0, true, false),
      ('demo', 10, 2, 2, 1, 'Diya', 6, 0, true, false)
    ) AS input(match_id, seq, round_id, innings, over, striker, runs, extras, legal, wicket)
  `)
  await client.query("UPDATE pg_temp.matches SET innings = 2, runs = 6, legal_balls = 1, target_runs = 8 WHERE id = 'demo'")
  assert.deepEqual(await readTopScorers(client, 'demo'), {
    roundId: 2, scorers: [{ striker: 'Asha', runs: 6 }, { striker: 'Diya', runs: 6 }]
  })
  assert.deepEqual(await readLastCompletedOver(client, 'demo'), {
    roundId: 2, over: { innings: 1, number: 1, runs: 7, wickets: 1, legalBalls: 6 }
  })

  await client.query(`
    INSERT INTO pg_temp.balls (match_id, seq, round_id, innings, over, striker, bowler,
      batter_runs, extras, is_legal, is_wicket, total_runs, total_wickets, total_legal_balls)
    VALUES ('demo', 11, 2, 2, 1, 'Diya', 'Bowler', 2, 0, true, false, 8, 0, 2)
  `)
  await client.query("UPDATE pg_temp.matches SET runs = 8, legal_balls = 2 WHERE id = 'demo'")
  assert.deepEqual(await readLastCompletedOver(client, 'demo'), {
    roundId: 2, over: { innings: 2, number: 1, runs: 8, wickets: 0, legalBalls: 2 }
  })
})
