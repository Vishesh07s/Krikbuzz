import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { pool } from '../server/src/db.js'
import { recordDemoDelivery } from '../server/src/deliveries.js'
import { readBalls } from '../server/src/matches.js'

test('demo saves the active batting pair and rotates players at delivery boundaries', async () => {
  let client
  try {
    client = await pool.connect()
    await client.query('CREATE TEMP TABLE matches (LIKE public.matches INCLUDING ALL)')
    await client.query('CREATE TEMP TABLE balls (LIKE public.balls INCLUDING ALL)')
    const summaries = await readFile(new URL('../server/db/migrations/011_innings_summaries.sql', import.meta.url), 'utf8')
    await client.query(summaries.replace('CREATE TABLE', 'CREATE TEMP TABLE'))
    await client.query('CREATE TEMP TABLE predictions (LIKE public.predictions INCLUDING ALL)')
    const migration = await readFile(new URL('../server/db/migrations/004_add_batting_pair.sql', import.meta.url), 'utf8')
    await client.query(migration)
    await client.query("INSERT INTO pg_temp.matches (id, legal_balls, last_seq, roster_version) VALUES ('demo', 4, 4, 1)")

    const bowl = outcome => recordDemoDelivery({
      async connect() {
        return { query: client.query.bind(client), release() {} }
      }
    }, () => (outcome + 0.5) / 14)

    const single = await bowl(3)
    assert.deepEqual([single.striker, single.bowler, single.legalBalls], ['Asha', 'Diya', 5])
    const wide = await bowl(12)
    assert.deepEqual([wide.striker, wide.bowler, wide.legalBalls], ['Kavya', 'Diya', 5])
    const overEnd = await bowl(3)
    assert.deepEqual([overEnd.striker, overEnd.bowler, overEnd.legalBalls], ['Kavya', 'Diya', 6])
    assert.deepEqual(overEnd.nextPlayers, { striker: 'Kavya', nonStriker: 'Asha', bowler: 'Maya' })
    assert.deepEqual(wide.nextPlayers, single.nextPlayers)

    const wicket = await bowl(13)
    assert.deepEqual([wicket.striker, wicket.bowler, wicket.wickets], ['Kavya', 'Maya', 1])
    assert.equal((await bowl(0)).striker, 'Meera')
    await client.query("UPDATE pg_temp.matches SET wickets = 9, striker_index = 9, non_striker_index = 10 WHERE id = 'demo'")
    const final = await bowl(13)
    assert.equal(final.wickets, 10)
    assert.equal(final.nextPlayers, null)

    const chase = await bowl(0)
    assert.deepEqual([chase.seq, chase.innings, chase.striker, chase.bowler], [11, 2, 'Diya', 'Asha'])
    const { rows } = await client.query('SELECT striker, bowler FROM pg_temp.balls WHERE seq = $1', [chase.seq])
    assert.deepEqual(rows, [{ striker: 'Diya', bowler: 'Asha' }])

    await client.query("UPDATE pg_temp.matches SET runs = target_runs WHERE id = 'demo'")
    const nextRound = await bowl(3)
    assert.deepEqual([nextRound.seq, nextRound.roundId, nextRound.innings, nextRound.striker, nextRound.bowler],
      [12, 2, 1, 'Virat Kohli', 'Arshdeep Singh'])
    assert.equal((await bowl(0)).striker, 'Vishesh')

    const { rows: [match] } = await client.query("SELECT roster_version FROM pg_temp.matches WHERE id = 'demo'")
    assert.equal(match.roster_version, 2)
    const { rows: [previous] } = await client.query('SELECT striker FROM pg_temp.balls WHERE seq = 11')
    assert.equal(previous.striker, 'Diya')
    const replay = await readBalls(client, 'demo', overEnd.seq - 1, overEnd.seq)
    assert.deepEqual(replay[0].nextPlayers, overEnd.nextPlayers)
  } finally {
    client?.release()
    await pool.end()
  }
})
