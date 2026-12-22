import assert from 'node:assert/strict'
import test from 'node:test'
import { makeDemoDelivery } from '../server/src/demo-delivery.js'

test('demo generator produces each supported delivery outcome', () => {
  const players = { striker: 'Asha', bowler: 'Diya' }
  const cases = [
    [0, 0, 0, true, false],
    [3, 1, 0, true, false],
    [6, 2, 0, true, false],
    [8, 3, 0, true, false],
    [9, 4, 0, true, false],
    [11, 6, 0, true, false],
    [12, 0, 1, false, false],
    [13, 0, 0, true, true]
  ]

  for (const [index, batterRuns, extras, isLegal, isWicket] of cases) {
    const delivery = makeDemoDelivery(players, () => (index + 0.5) / 14)
    assert.deepEqual(delivery, { ...players, batterRuns, extras, isLegal, isWicket })
  }
})
