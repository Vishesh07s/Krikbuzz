import assert from 'node:assert/strict'
import test from 'node:test'
import { formatOvers, runRate, scoreDelivery } from '../server/src/scoring.js'

test('a wide adds runs and the next legal delivery completes the over', () => {
  const start = { runs: 41, wickets: 2, legalBalls: 35 }
  const wide = scoreDelivery(start, { batterRuns: 0, extras: 1, isWicket: false, isLegal: false })
  assert.deepEqual(wide, { over: 6, runs: 42, wickets: 2, legalBalls: 35 })
  assert.equal(formatOvers(wide.legalBalls), '5.5')
  assert.equal(runRate(wide.runs, wide.legalBalls), 7.2)

  const wicket = scoreDelivery(wide, { batterRuns: 0, extras: 0, isWicket: true, isLegal: true })
  assert.deepEqual(wicket, { over: 6, runs: 42, wickets: 3, legalBalls: 36 })
  assert.equal(formatOvers(wicket.legalBalls), '6.0')
  assert.equal(runRate(wicket.runs, wicket.legalBalls), 7)
  assert.equal(scoreDelivery(wicket, { batterRuns: 4, extras: 0, isWicket: false, isLegal: true }).over, 7)
  assert.equal(runRate(1, 0), 0)
})
