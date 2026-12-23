import express from 'express'
import jwt from 'jsonwebtoken'
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const deriveKey = promisify(scrypt)

export function signupRouter(db, secret) {
  const router = express.Router()

  router.post('/signup', express.json({ limit: '8kb' }), async (req, res) => {
    const { email, password, name } = req.body ?? {}
    const normalized = typeof email === 'string' ? email.trim().toLowerCase() : ''
    const displayName = typeof name === 'string' ? name.trim() : ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 254 ||
        !displayName || displayName.length > 100 ||
        typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Invalid signup details' })
    }

    const salt = randomBytes(16).toString('hex')
    const key = await deriveKey(password, salt, 64)
    const passwordHash = salt + ':' + key.toString('hex')
    const { rows: [user] } = await db.query(
      `INSERT INTO users (email, name, password_hash)
       VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING
       RETURNING id, email, name, role`,
      [normalized, displayName, passwordHash]
    )
    if (!user) return res.status(409).json({ error: 'Email already registered' })

    return res.status(201).json({ token: signToken(user), user })
  })

  function signToken(user) {
    return jwt.sign({ role: user.role }, secret, {
      subject: String(user.id), expiresIn: '1h', algorithm: 'HS256'
    })
  }

  router.post('/login', express.json({ limit: '8kb' }), async (req, res) => {
    const { email, password } = req.body ?? {}
    const normalized = typeof email === 'string' ? email.trim().toLowerCase() : ''
    if (!normalized || normalized.length > 254 ||
        typeof password !== 'string' || !password || password.length > 128) {
      return res.status(400).json({ error: 'Invalid login details' })
    }

    const { rows: [account] } = await db.query(
      'SELECT id, email, name, role, password_hash FROM users WHERE email = $1',
      [normalized]
    )
    const [salt, hash] = account?.password_hash.split(':') ?? ['0'.repeat(32), '0'.repeat(128)]
    const key = await deriveKey(password, salt, 64)
    const savedKey = Buffer.from(hash, 'hex')
    if (savedKey.length !== key.length || !timingSafeEqual(key, savedKey) || !account) {
      return res.status(401).json({ error: 'Invalid email or password' })
    }

    const { password_hash, ...user } = account
    return res.json({ token: signToken(user), user })
  })

  return router
}
