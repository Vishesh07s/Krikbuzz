import { advanceDemoInnings, overForDelivery, OVERS_PER_INNINGS } from './scoring.js'

export function predictionTarget(match, lastDeliveryOver) {
  const next = { ...match }
  if (advanceDemoInnings(next)) {
    return { roundId: next.round_id, innings: next.innings, over: 1 }
  }

  const deliveryOver = overForDelivery(match.legal_balls)
  // A wide can start an over without changing the legal-ball count.
  const over = deliveryOver + (lastDeliveryOver === deliveryOver ? 1 : 0)
  if (over <= OVERS_PER_INNINGS) {
    return { roundId: match.round_id, innings: match.innings, over }
  }

  return match.innings === 1
    ? { roundId: match.round_id, innings: 2, over: 1 }
    : { roundId: match.round_id + 1, innings: 1, over: 1 }
}
