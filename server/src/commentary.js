import { classifyText } from './gemini.js'

function optionsFor({ striker, bowler, batterRuns, extras, isWicket, runs, wickets }) {
  const score = runs + '/' + wickets
  const result = isWicket ? 'Wicket!'
    : extras ? extras + (extras === 1 ? ' extra' : ' extras')
    : batterRuns === 0 ? 'Dot ball'
    : batterRuns + (batterRuns === 1 ? ' run' : ' runs') + ' for ' + striker

  return {
    action: result + ' - the score is ' + score + '.',
    matchup: bowler + ' to ' + striker + ' - ' + result + '. ' + score + '.',
    score: score + ' on the board. ' + result + '.'
  }
}

export function fallbackCommentary(ball) {
  return { source: 'fallback', text: optionsFor(ball).matchup }
}

// Cache a style, never the rendered names or score from another delivery.
export function createCommentaryGenerator(db, { key = process.env.GEMINI_API_KEY, request = fetch } = {}) {
  const pending = new Map()


  async function loadChoice(outcome, templates) {
    const { rows: [saved] } = await db.query(
      'SELECT choice FROM commentary_templates WHERE outcome = $1', [outcome]
    )
    if (saved) return saved.choice
    if (!key?.trim()) return null

    const choice = await classifyText(JSON.stringify(templates), {
      instructions: 'Choose the most natural one-line cricket commentary template for this delivery outcome. Emphasize big events and keep routine balls concise.',
      feature: 'commentary', field: 'choice', choices: Object.keys(templates)
    }, { db, key, request }).catch(error => {
      if (error.code === 'GEMINI_LIMIT') return null
      throw error
    })
    if (!choice) return null
    const { rows: [stored] } = await db.query(
      `INSERT INTO commentary_templates (outcome, choice) VALUES ($1, $2)
       ON CONFLICT (outcome) DO UPDATE SET choice = commentary_templates.choice
       RETURNING choice`, [outcome, choice]
    )
    return stored.choice
  }

  return async function generate(ball) {
    const outcome = ball.isWicket ? 'wicket' : ball.extras ? 'extras-' + ball.extras : 'runs-' + ball.batterRuns
    if (!pending.has(outcome)) {
      const templates = optionsFor({ ...ball, striker: '{striker}', bowler: '{bowler}', runs: '{runs}', wickets: '{wickets}' })
      pending.set(outcome, loadChoice(outcome, templates).finally(() => pending.delete(outcome)))
    }
    const choice = await pending.get(outcome)
    if (!choice) return fallbackCommentary(ball)
    return { source: 'ai', text: optionsFor(ball)[choice] }
  }
}
