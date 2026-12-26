import { formatOvers, runRate } from '../../server/src/scoring.js'

const key = 'krikbuzz-demo-score-v1'

export function saveScore({ roundId, innings, runs, wickets, legalBalls, targetRuns, lastSeq }) {
  try {
    const previous = readScore()
    if (previous && previous.lastSeq > lastSeq) return
    localStorage.setItem(key, JSON.stringify({
      roundId, innings, runs, wickets, legalBalls, targetRuns, lastSeq, savedAt: Date.now()
    }))
  } catch {
    // Storage may be blocked or full. Live updates must continue.
  }
}

export function readScore() {
  try {
    const score = JSON.parse(localStorage.getItem(key))
    if (!score) return null
    const { roundId, innings, runs, wickets, legalBalls, targetRuns, lastSeq, savedAt } = score
    if (![roundId, runs, wickets, legalBalls, lastSeq, savedAt].every(n => Number.isSafeInteger(n) && n >= 0)
      || roundId < 1 || ![1, 2].includes(innings) || wickets > 10 || legalBalls > 120
      || savedAt === 0 || savedAt > 8640000000000000
      || (targetRuns != null && !Number.isSafeInteger(targetRuns))) return null
    return { ...score, overs: formatOvers(legalBalls), runRate: runRate(runs, legalBalls) }
  } catch {
    return null
  }
}
