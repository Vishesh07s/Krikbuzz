import React, { useEffect, useState } from 'react'
import { predictionBuckets } from '../../server/src/prediction-scoring.js'

const resultLabels = { correct: 'Correct prediction', adjacent: 'Adjacent bucket', incorrect: 'Incorrect prediction' }

function PredictionResult({ result }) {
  const { roundId, innings, over, predictedBucket, actualRuns, actualBucket, points } = result
  return (
    <section className={'prediction-result ' + result.result} aria-labelledby="prediction-result-heading">
      <h3 id="prediction-result-heading">{resultLabels[result.result]}</h3>
      <p>Round {roundId} / Innings {innings} / Over {over}</p>
      <dl>
        <div><dt>Your pick</dt><dd>{predictedBucket} runs</dd></div>
        <div><dt>Actual runs</dt><dd>{actualRuns}</dd></div>
        <div><dt>Actual bucket</dt><dd>{actualBucket} runs</dd></div>
        <div><dt>Points earned</dt><dd>{points}</dd></div>
      </dl>
    </section>
  )
}

export function PredictionPanel({ matchId, target, account, connected, settledSeq }) {
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const targetKey = [target.roundId, target.innings, target.over].join('/')
  const currentFeedback = feedback?.key === targetKey ? feedback : null
  const locked = currentFeedback?.locked
  const [latestResult, setLatestResult] = useState(null)
  const [resultError, setResultError] = useState(false)
  const fanToken = account?.user.role === 'fan' ? account.token : null

  useEffect(() => {
    if (!fanToken || !connected) return
    const controller = new AbortController()
    async function loadResult() {
      try {
        const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/predictions/me', {
          headers: { Authorization: 'Bearer ' + fanToken },
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
        })
        if (!response.ok) throw new Error('Prediction result request failed')
        const { latestResult } = await response.json()
        if (controller.signal.aborted) return
        setLatestResult(latestResult)
        setResultError(false)
      } catch {
        if (!controller.signal.aborted) setResultError(true)
      }
    }
    loadResult()
    return () => controller.abort()
  }, [matchId, fanToken, connected, settledSeq])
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
        setFeedback({ key: targetKey, locked: true, text: 'Prediction saved for ' + result.prediction.bucket + ' runs.' })
      } else {
        const text = response.status === 401 ? 'Sign out and sign in again.'
          : result.predictionTarget ? 'That prediction window closed before submission.'
          : result.error || 'Could not save the prediction.'
        setFeedback({ key: targetKey, locked: response.status === 409, error: true, text })
      }
    } catch {
      setFeedback({ key: targetKey, error: true, text: 'Could not confirm that the prediction was saved. Try again.' })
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
      {currentFeedback && <p role={currentFeedback.error ? 'alert' : 'status'}>{currentFeedback.text}</p>}
      {resultError && <p role="status">Could not refresh your prediction result.</p>}
      <div aria-live="polite">
        {latestResult && <PredictionResult result={latestResult} />}
      </div>
    </section>
  )
}
