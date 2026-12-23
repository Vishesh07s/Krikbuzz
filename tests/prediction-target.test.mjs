import assert from 'node:assert/strict'
import test from 'node:test'
import { predictionTarget } from '../server/src/prediction-target.js'

const opening = { round_id: 1, innings: 1, runs: 0, wickets: 0, legal_balls: 0, target_runs: null }
const target = (roundId, innings, over) => ({ roundId, innings, over })

test('an over locks on its first delivery even when it starts with a wide', () => {
  assert.deepEqual(predictionTarget(opening, null), target(1, 1, 1))
  assert.deepEqual(predictionTarget({ ...opening, runs: 1 }, 1), target(1, 1, 2))
  assert.deepEqual(predictionTarget({ ...opening, legal_balls: 5 }, 1), target(1, 1, 2))
  const firstOverFinished = { ...opening, legal_balls: 6 }
  assert.deepEqual(predictionTarget(firstOverFinished, 1), target(1, 1, 2))
  assert.deepEqual(predictionTarget(firstOverFinished, 2), target(1, 1, 3))
})

test('prediction window moves to the next innings or round', () => {
  const finalOver = { ...opening, legal_balls: 114 }
  assert.deepEqual(predictionTarget(finalOver, 19), target(1, 1, 20))
  assert.deepEqual(predictionTarget(finalOver, 20), target(1, 2, 1))
  assert.deepEqual(predictionTarget({ ...opening, legal_balls: 120 }, 20), target(1, 2, 1))
  assert.deepEqual(predictionTarget({ ...opening, wickets: 10 }, 4), target(1, 2, 1))
  const chase = { ...opening, innings: 2, target_runs: 10, runs: 10 }
  assert.deepEqual(predictionTarget(chase, 3), target(2, 1, 1))
  assert.equal(chase.innings, 2)
  assert.deepEqual(predictionTarget({ ...finalOver, innings: 2, target_runs: 10 }, 20), target(2, 1, 1))
})
