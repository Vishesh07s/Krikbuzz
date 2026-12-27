import React, { useEffect, useState } from 'react'

export function mergeChat(previous, incoming) {
  const byId = new Map(previous.map(message => [message.id, message]))
  for (const message of incoming) {
    if (typeof message?.id === 'string' && /^\d+$/.test(message.id)) byId.set(message.id, message)
  }
  return [...byId.values()]
    .sort((a, b) => b.id.length - a.id.length || b.id.localeCompare(a.id))
    .slice(0, 50)
}

function ChatComposer({ endpoint, account, onMessages }) {
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function send(event) {
    event.preventDefault()
    if (pending || !text.trim()) return
    setPending(true)
    setError('')
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + account.token },
        body: JSON.stringify({ text: text.trim() }),
        signal: AbortSignal.timeout(10000)
      })
      const result = await response.json()
      if (!response.ok) {
        const wait = response.headers.get('Retry-After')
        setError(response.status === 401 ? 'Sign out and sign in again.'
          : response.status === 429 && wait ? 'Chat limit reached. Try again in ' + wait + ' seconds.'
          : result.error || 'Could not send the message.')
        return
      }
      onMessages(previous => mergeChat(previous, [result.message]))
      setText('')
    } catch {
      setError('Could not confirm delivery. Check chat before retrying.')
    } finally {
      setPending(false)
    }
  }

  return (
    <form className="chat-form" onSubmit={send}>
      <label htmlFor="chat-text">Message</label>
      <textarea id="chat-text" rows={2} maxLength={500} value={text} disabled={pending}
        onChange={event => setText(event.target.value)} required />
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={pending || !text.trim()}>{pending ? 'Sending...' : 'Send'}</button>
    </form>
  )
}

export function MatchChat({ matchId, account, connection, messages, onMessages }) {
  const [history, setHistory] = useState('loading')
  const [attempt, setAttempt] = useState(0)
  const endpoint = '/api/matches/' + encodeURIComponent(matchId) + '/chat'

  useEffect(() => {
    if (connection === 'Reconnecting') return
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(endpoint, { signal: controller.signal, cache: 'no-store' })
        if (!response.ok) throw new Error('Chat history request failed')
        const { messages: saved } = await response.json()
        if (controller.signal.aborted) return
        onMessages(previous => mergeChat(previous, saved))
        setHistory('ready')
      } catch {
        if (!controller.signal.aborted) setHistory('error')
      }
    }
    load()
    return () => controller.abort()
  }, [endpoint, connection, attempt, onMessages])

  return (
    <section className="match-chat" aria-labelledby="chat-heading">
      <h2 id="chat-heading" tabIndex={-1}>Match chat</h2>
      {account?.user.role === 'fan' ? (
        <ChatComposer key={account.user.id} endpoint={endpoint} account={account} onMessages={onMessages} />
      ) : <p>{account ? 'Chat is open to fan accounts.' : 'Sign in with a fan account to join the chat.'}</p>}
      {history === 'error' && (
        <div><p role="alert">Could not load chat history.</p>
          <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry history</button>
        </div>
      )}
      {messages.length ? (
        <ul className="chat-log" role="list" aria-label="Recent messages" tabIndex={0}>
          {messages.map(message => (
            <li key={message.id}><strong>{message.name}</strong><p>{message.text}</p></li>
          ))}
        </ul>
      ) : history === 'loading' ? <p role="status">Loading chat...</p>
        : history === 'ready' ? <p role="status">No messages yet.</p> : null}
    </section>
  )
}
