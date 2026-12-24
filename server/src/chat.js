import express from 'express'

import { requireAuth } from './require-auth.js'
import { moderateChat } from './moderation.js'

export function chatRouter(db, { secret = process.env.JWT_SECRET, moderate = text => moderateChat(text, { db }), now = Date.now, canPost = () => true, onMessage } = {}) {
  const router = express.Router()

  router.get('/:id/chat', async (req, res) => {
    const { rows } = await db.query(
      `SELECT recent.id::text AS id, recent.user_id AS "userId", users.name,
              recent.text, recent.created_at AS "createdAt"
       FROM matches
       LEFT JOIN LATERAL (
         SELECT id, user_id, text, created_at
         FROM chat_messages
         WHERE match_id = matches.id
         ORDER BY id DESC
         LIMIT 50
       ) AS recent ON true
       LEFT JOIN users ON users.id = recent.user_id
       WHERE matches.id = $1
       ORDER BY recent.id`,
      [req.params.id]
    )
    if (!rows.length) return res.status(404).json({ error: 'Match not found' })
    return res.json({ messages: rows.filter(message => message.id !== null) })
  })

  const attempts = new Map()
  function reserveSlot(userId) {
    const time = now()
    const recent = (attempts.get(userId) ?? []).filter(at => at > time - 10000)
    if (recent.length >= 5) return Math.ceil((recent[0] + 10000 - time) / 1000)
    recent.push(time)
    attempts.set(userId, recent)
    setTimeout(() => {
      if (attempts.get(userId) === recent) attempts.delete(userId)
    }, 10000).unref()
    return 0
  }

  if (secret?.length >= 32) {
    router.post('/:id/chat', requireAuth(secret), express.json({ limit: '4kb' }), async (req, res) => {
      if (req.auth.role !== 'fan') return res.status(403).json({ error: 'Fan access required' })
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
      if (!text || [...text].length > 500 || text.includes('\0')) {
        return res.status(400).json({ error: 'Enter 1 to 500 characters' })
      }

      if (!canPost()) return res.status(503).json({ error: 'Chat is starting. Try again shortly.' })
      const retry = reserveSlot(req.auth.userId)
      if (retry) return res.set('Retry-After', String(retry)).status(429).json({ error: 'Chat limit reached' })
      const matchId = req.params.id
      const match = await db.query('SELECT 1 FROM matches WHERE id = $1', [matchId])
      if (!match.rowCount) return res.status(404).json({ error: 'Match not found' })

      const decision = await moderate(text).catch(() => 'unavailable')
      if (decision === 'block') return res.status(422).json({ error: 'Message blocked by moderation' })
      if (decision !== 'allow') return res.status(503).json({ error: 'Moderation unavailable. Try again later.' })

      if (!canPost()) return res.status(503).json({ error: 'Chat is starting. Try again shortly.' })

      const { rows: [message] } = await db.query(
        `WITH saved AS (
           INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1, $2, $3)
           RETURNING id, user_id, text, created_at
         )
         SELECT saved.id::text AS id, saved.user_id AS "userId", users.name,
                saved.text, saved.created_at AS "createdAt"
         FROM saved JOIN users ON users.id = saved.user_id`,
        [matchId, req.auth.userId, text]
      )
      try {
        onMessage?.(matchId, message)
      } catch (error) {
        console.error('Chat publish failed', error.code ?? error.message)
      }
      return res.status(201).json({ message })
    })
  }

  return router
}
