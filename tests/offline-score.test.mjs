import test from 'node:test'
import assert from 'node:assert/strict'
import { saveScore, readScore } from '../client/src/offline-score.js'

test('offline snapshot only saves public score data and ignores older replay', () => {
  let raw
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => raw,
    setItem: (_, value) => { raw = value }
  } })
  try {
    const score = { roundId: 3, innings: 2, runs: 44, wickets: 1, legalBalls: 31, targetRuns: 90, lastSeq: 41 }
    saveScore({ ...score, token: 'private', messages: ['private'] })
    saveScore({ ...score, lastSeq: 40, runs: 40 })
    const { savedAt, ...saved } = readScore()
    assert.ok(savedAt > 0)
    assert.deepEqual(saved, { ...score, runRate: 8.52, overs: '5.1' })
    raw = '{'
    assert.equal(readScore(), null)
    raw = JSON.stringify({ ...score, runs: {}, savedAt })
    assert.equal(readScore(), null)
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  }
})
