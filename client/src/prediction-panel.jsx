import React, { useState } from 'react'
import { predictionBuckets } from '../../server/src/prediction-scoring.js'

export function PredictionPanel({ matchId, target, account, connected }) {
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const targetKey = [target.roundId, target.innings, target.over].join('/')
  const locked = feedback?.key === targetKey && feedback.locked
  const label = 'Round ' + target.roundId + ' / Innings ' + target.innings + ' / Over ' + target.over

  async function submit(event) {
    event.preventDefault()
    if (pending || locked || !connected) return
    const bucket = new FormData(event.currentTarget).get('bucket')
    if (!predictionBuckets.includes(bucket)) return
    setPending(true)
    setFeedback(null)

    try {
      const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/predictions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + account.token },
        body: JSON.stringify({ ...target, bucket }),
        signal: AbortSignal.timeout(10000)
      })
      const result = await response.json()
      if (response.ok) {
        setFeedback({ key: targetKey, locked: true, label, text: 'Prediction saved for ' + result.prediction.bucket + ' runs.' })
      } else {
        const text = response.status === 401 ? 'Sign out and sign in again.'
          : result.predictionTarget ? 'That prediction window closed before submission.'
          : result.error || 'Could not save the prediction.'
        setFeedback({ key: targetKey, locked: response.status === 409, error: true, label, text })
      }
    } catch {
      setFeedback({ key: targetKey, error: true, label, text: 'Could not confirm that the prediction was saved. Try again.' })
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="predict" aria-labelledby="predict-heading">
      <h2 id="predict-heading" tabIndex={-1}>Predict the next over</h2>
      <p className="prediction-target">{label}</p>
      {!account && <p>Sign in with a fan account to make a prediction.</p>}
      {account && account.user.role !== 'fan' && <p>Predictions are open to fan accounts.</p>}
      {account?.user.role === 'fan' && (
        <form key={targetKey} onSubmit={submit}>
          <fieldset disabled={pending || locked || !connected}>
            <legend>Total runs in the over</legend>
            <div className="pick-options">
              {predictionBuckets.map(bucket => (
                <label key={bucket}><input type="radio" name="bucket" value={bucket} required />{bucket} runs</label>
              ))}
            </div>
            <button type="submit">{pending ? 'Submitting...' : 'Submit prediction'}</button>
          </fieldset>
          {!connected && <p role="status">Waiting for the live prediction window.</p>}
        </form>
      )}
      {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.label}. {feedback.text}</p>}
    </section>
  )
}
