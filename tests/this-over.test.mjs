import assert from 'node:assert/strict'
import test from 'node:test'
import { appendToOver } from '../client/src/live-score.js'

test('This Over keeps illegal deliveries in order and resets at the next over or innings', () => {
  const first = { seq: 10, roundId: 3, innings: 1, over: 2, batterRuns: 0, extras: 1, isLegal: false }
  const wide = appendToOver(null, first)
  const replay = appendToOver(wide, { ...first, seq: 11, extraType: 'no-ball' })
  assert.deepEqual(replay.deliveries.map(ball => ball.seq), [10, 11])
  assert.equal(replay.deliveries[1].extraType, 'no-ball')
  assert.equal(appendToOver(replay, first), replay)
  const newOver = appendToOver(replay, { ...first, seq: 12, over: 3 })
  assert.deepEqual(newOver.deliveries.map(ball => ball.seq), [12])
  const newInnings = appendToOver(newOver, { ...first, seq: 13, innings: 2, over: 3 })
  assert.equal(newInnings.deliveries.length, 1)
  assert.equal(newInnings.innings, 2)
})
