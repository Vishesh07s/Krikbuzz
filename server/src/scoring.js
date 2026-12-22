export const OVERS_PER_INNINGS = 20

export function overForDelivery(legalBalls) {
  return Math.floor(legalBalls / 6) + 1
}

export function formatOvers(legalBalls) {
  return Math.floor(legalBalls / 6) + '.' + legalBalls % 6
}

export function runRate(runs, legalBalls) {
  return legalBalls === 0 ? 0 : Number((runs * 6 / legalBalls).toFixed(2))
}

export function scoreDelivery(score, delivery) {
  return {
    over: overForDelivery(score.legalBalls),
    runs: score.runs + delivery.batterRuns + delivery.extras,
    wickets: score.wickets + (delivery.isWicket ? 1 : 0),
    legalBalls: score.legalBalls + (delivery.isLegal ? 1 : 0)
  }
}

export function inningsComplete({ innings, runs, wickets, legalBalls, targetRuns }) {
  const targetReached = innings === 2 && targetRuns != null && runs >= targetRuns
  return targetReached || wickets >= 10 || legalBalls >= OVERS_PER_INNINGS * 6
}

export function overSettled(delivery, score) {
  return (delivery.isLegal && score.legalBalls % 6 === 0) || inningsComplete(score)
}

export function advanceDemoInnings(match) {
  if (!inningsComplete({
    innings: match.innings,
    runs: match.runs,
    wickets: match.wickets,
    legalBalls: match.legal_balls,
    targetRuns: match.target_runs
  })) return

  if (match.innings === 1) {
    match.innings = 2
    match.target_runs = match.runs + 1
  } else {
    match.innings = 1
    match.round_id += 1
    match.target_runs = null
  }
  match.runs = 0
  match.wickets = 0
  match.legal_balls = 0
  return true
}
