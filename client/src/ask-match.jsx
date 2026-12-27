import React, { useEffect, useRef, useState } from 'react'

const shortcuts = [
  ['Top scorer', 'Who is the top scorer?'],
  ['Last over', 'What happened in the last over?'],
  ['Score', 'What is the current score?'],
  ['Run rate', 'What is the current run rate?'],
  ['Boundaries', 'How many fours and sixes?'],
  ['Most wickets', 'Who has taken the most wickets?'],
  ['Runs needed', 'How many runs are needed to win?']
]

export function AskMatch({ matchId }) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const active = useRef(null)

  useEffect(() => () => active.current?.abort(), [])

  async function ask(text) {
    if (!text.trim() || active.current) return
    const controller = new AbortController()
    active.current = controller
    setQuestion(text)
    setAnswer('')
    setError('')
    setPending(true)
    try {
      const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text.trim() }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
      })
      if (response.status === 429) {
        const seconds = Number(response.headers.get('Retry-After'))
        setError(seconds > 0 ? 'Ask is busy. Try again in ' + seconds + 's.' : 'Ask is busy. Try again shortly.')
        return
      }
      const result = await response.json()
      if (!response.ok || typeof result.answer !== 'string') throw new Error('Ask failed')
      setAnswer(result.answer)
    } catch {
      if (!controller.signal.aborted) setError('Could not get an answer. Try again.')
    } finally {
      active.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return (
    <section className="ask-match" aria-labelledby="ask-heading">
      <h2 id="ask-heading" tabIndex={-1}>Ask the Match</h2>
      <div className="ask-shortcuts">
        {shortcuts.map(([label, text]) => (
          <button key={label} type="button" disabled={pending} onClick={() => ask(text)}>{label}</button>
        ))}
      </div>
      <form className="ask-form" onSubmit={event => {
        event.preventDefault()
        ask(question)
      }}>
        <label htmlFor="match-question">Your question</label>
        <textarea id="match-question" rows={2} maxLength={300} value={question} disabled={pending} required
          onChange={event => setQuestion(event.target.value)} />
        <button type="submit" disabled={pending || !question.trim()}>Ask</button>
      </form>
      <div role="status" className="ask-answer">{pending ? 'Finding the answer...' : answer}</div>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
