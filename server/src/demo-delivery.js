import { inningsComplete } from './scoring.js'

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

const originalTeams = [
  ['Asha', 'Kavya', 'Meera', 'Riya', 'Tara', 'Leela', 'Naina', 'Anika', 'Isha', 'Sana', 'Zoya'],
  ['Diya', 'Maya', 'Neha', 'Sara', 'Reva', 'Simran', 'Priya', 'Jaya', 'Nisha', 'Kiran', 'Mira']
]

// Starting XIs from the IPL finals. Vishesh replaces Devdutt Padikkal in the demo.
const iplBattingOrders = [
  ['Virat Kohli', 'Vishesh', 'Rajat Patidar', 'Krunal Pandya', 'Tim David', 'Jitesh Sharma',
    'Romario Shepherd', 'Bhuvneshwar Kumar', 'Jacob Duffy', 'Josh Hazlewood', 'Rasikh Salam Dar'],
  ['Priyansh Arya', 'Josh Inglis', 'Shreyas Iyer', 'Nehal Wadhera', 'Shashank Singh', 'Marcus Stoinis',
    'Azmatullah Omarzai', 'Kyle Jamieson', 'Vijaykumar Vyshak', 'Arshdeep Singh', 'Yuzvendra Chahal']
]
const iplBowlingOrders = [
  ['Bhuvneshwar Kumar', 'Josh Hazlewood', 'Jacob Duffy', 'Krunal Pandya', 'Rasikh Salam Dar'],
  ['Arshdeep Singh', 'Kyle Jamieson', 'Azmatullah Omarzai', 'Vijaykumar Vyshak', 'Yuzvendra Chahal']
]

export function demoPlayers(match) {
  const useIplRoster = match.roster_version === 2
  const battingTeam = (useIplRoster ? iplBattingOrders : originalTeams)[match.innings - 1]
  const bowlers = (useIplRoster ? iplBowlingOrders : originalTeams)[2 - match.innings]
  const strikerIndex = match.striker_index ?? 0
  const nonStrikerIndex = match.non_striker_index ?? match.wickets + 1

  return {
    striker: battingTeam[strikerIndex],
    nonStriker: battingTeam[nonStrikerIndex],
    bowler: bowlers[Math.floor(match.legal_balls / 6) % 5],
    strikerIndex,
    nonStrikerIndex
  }
}

export function activeDemoPlayers(match) {
  if (inningsComplete({
    innings: match.innings, runs: match.runs, wickets: match.wickets,
    legalBalls: match.legal_balls, targetRuns: match.target_runs
  })) return null

  const { striker, nonStriker, bowler } = demoPlayers(match)
  return { striker, nonStriker, bowler }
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
