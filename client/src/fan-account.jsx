import React, { useState } from 'react'

export function FanAccount({ account, onAccount }) {
  const [mode, setMode] = useState('login')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const signup = mode === 'signup'

  async function submit(event) {
    event.preventDefault()
    if (pending) return
    const fields = new FormData(event.currentTarget)
    const body = { email: fields.get('email'), password: fields.get('password') }
    if (signup) body.name = fields.get('name')
    setPending(true)
    setError('')

    try {
      const response = await fetch('/api/auth/' + mode, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000)
      })
      const result = await response.json()
      if (!response.ok) {
        setError(result.error || 'Authentication failed.')
        return
      }
      if (typeof result.token !== 'string' || !result.user) throw new Error('Unexpected auth response')
      onAccount({ user: result.user, token: result.token })
    } catch {
      setError('Could not reach the account service. Try again.')
    } finally {
      setPending(false)
    }
  }

  function switchMode() {
    setMode(signup ? 'login' : 'signup')
    setError('')
  }

  return (
    <details className="account">
      <summary>{account ? 'Signed in as ' + account.user.name : 'Fan account'}</summary>
      {account ? (
        <button type="button" onClick={() => onAccount(null)}>Sign out</button>
      ) : (
        <form key={mode} className="account-form" onSubmit={submit}>
          {signup && <label>Name<input name="name" autoComplete="name" maxLength={100} required /></label>}
          <label>Email<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
          <label>Password<input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'}
            minLength={signup ? 8 : undefined} maxLength={128} required /></label>
          {error && <p role="alert">{error}</p>}
          <div className="account-actions">
            <button type="submit" disabled={pending}>{pending ? 'Please wait...' : signup ? 'Create account' : 'Sign in'}</button>
            <button type="button" className="account-switch" disabled={pending} onClick={switchMode}>
              {signup ? 'Switch to sign in' : 'Switch to sign up'}
            </button>
          </div>
        </form>
      )}
    </details>
  )
}
