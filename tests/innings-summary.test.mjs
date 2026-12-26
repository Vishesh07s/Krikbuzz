import test from 'node:test'
import assert from 'node:assert/strict'
import { summarizeInnings } from '../server/src/innings-summary.js'

const wide = {
  seq: 130, roundId: 2, innings: 2, over: 1, striker: 'Dev', bowler: 'Sam',
  batterRuns: 0, extras: 1, isLegal: false, isWicket: false, runs: 1, wickets: 0, legalBalls: 0
}
const four = { ...wide, seq: 131, batterRuns: 4, extras: 0, isLegal: true, runs: 5, legalBalls: 1 }

test('Gemini selects three grounded highlights for a completed chase', async () => {
  const options = {
    key: 'test', db: { query: async () => ({ rows: [{ allowed: true }] }) },
    request: async () => Response.json({ candidates: [{
      finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ choice: 'batting' }) }] }
    }] })
  }
  const result = await summarizeInnings([wide, four], 5, options)
  assert.equal(result.source, 'ai')
  assert.match(result.text, /5\/0 in 0\.1 overs/)
  assert.deepEqual(result.highlights, ['Dev scored 4.', 'Fours and sixes combined: 1.', 'Over 1 yielded 5 runs.'])
})

test('incomplete, mixed and truncated innings are skipped', async () => {
  for (const balls of [[], [wide], [four], [{ ...wide, roundId: 1 }, four], [wide, { ...four, seq: 132 }]]) {
    assert.equal(await summarizeInnings(balls, 5, { key: '' }), null)
  }
})

test('budget exhaustion returns a labelled recap without a provider call', async () => {
  let called = false
  const result = await summarizeInnings([wide, four], 5, {
    key: 'test', db: { query: async () => ({ rows: [{ allowed: false }] }) },
    request: async () => { called = true }
  })
  assert.equal(called, false)
  assert.equal(result.source, 'fallback')
  assert.equal(result.highlights.length, 3)
  assert.ok(result.highlights.includes('Extras contributed 1 run.'))
})

test('an unrecognized model response cannot inject an invented score', async () => {
  const result = await summarizeInnings([wide, four], 5, {
    key: 'test', db: { query: async () => ({ rows: [{ allowed: true }] }) },
    request: async () => Response.json({ candidates: [{
      finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ choice: '999 runs' }) }] }
    }] })
  })
  assert.equal(result.source, 'fallback')
  assert.doesNotMatch(JSON.stringify(result), /999/)
})
