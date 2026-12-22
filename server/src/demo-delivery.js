const outcomes = [0, 0, 0, 1, 1, 1, 2, 2, 3, 4, 4, 6, 'wide', 'wicket']

export function makeDemoDelivery({ striker, bowler }, random = Math.random) {
  const outcome = outcomes[Math.floor(random() * outcomes.length)]

  return {
    striker,
    bowler,
    batterRuns: typeof outcome === 'number' ? outcome : 0,
    extras: outcome === 'wide' ? 1 : 0,
    isLegal: outcome !== 'wide',
    isWicket: outcome === 'wicket'
  }
}

const teams = [
  ['Asha', 'Kavya', 'Meera', 'Riya', 'Tara', 'Leela', 'Naina', 'Anika', 'Isha', 'Sana', 'Zoya'],
  ['Diya', 'Maya', 'Neha', 'Sara', 'Reva', 'Simran', 'Priya', 'Jaya', 'Nisha', 'Kiran', 'Mira']
]

export function demoPlayers(match) {
  const battingTeam = teams[match.innings - 1]
  const bowlingTeam = teams[2 - match.innings]
  const strikerIndex = match.striker_index ?? 0
  const nonStrikerIndex = match.non_striker_index ?? match.wickets + 1

  return {
    striker: battingTeam[strikerIndex],
    bowler: bowlingTeam[Math.floor(match.legal_balls / 6) % 5],
    strikerIndex,
    nonStrikerIndex
  }
}

export function nextBattingPair(players, delivery, score) {
  if (score.wickets === 10) return [null, null]

  let { strikerIndex, nonStrikerIndex } = players
  if (delivery.isWicket) strikerIndex = score.wickets + 1

  const ranOdd = delivery.batterRuns % 2 === 1
  const completedOver = delivery.isLegal && score.legalBalls % 6 === 0
  return ranOdd === completedOver
    ? [strikerIndex, nonStrikerIndex]
    : [nonStrikerIndex, strikerIndex]
}
