import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import express from 'express'
import jwt from 'jsonwebtoken'
import { pool } from '../server/src/db.js'
import { requireAdmin, requireAuth } from '../server/src/require-auth.js'
import { signupRouter } from '../server/src/signup.js'

test('signup cannot grant admin access', async () => {
  let client
  let server
  try {
    client = await pool.connect()
    const migration = await readFile(new URL('../server/db/migrations/001_create_users.sql', import.meta.url), 'utf8')
    await client.query(migration.replace('CREATE TABLE IF NOT EXISTS users', 'CREATE TEMP TABLE users'))

    const secret = randomBytes(32).toString('hex')
    const app = express()
    app.use('/api/auth', signupRouter(client, secret))
    app.post('/admin', requireAuth(secret), requireAdmin, (req, res) => res.sendStatus(204))
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')

    const base = 'http://127.0.0.1:' + server.address().port
    const post = (path, body, token) => fetch(base + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {})
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(3000)
    })

    const credentials = { email: 'fan@example.test', password: 'test-password' }
    const signup = await post('/api/auth/signup', { ...credentials, name: 'Test Fan', role: 'admin' })
    assert.equal(signup.status, 201)
    const created = await signup.json()
    assert.equal(created.user.role, 'fan')
    assert.equal(jwt.verify(created.token, secret, { algorithms: ['HS256'] }).role, 'fan')
    assert.equal((await post('/admin', {}, created.token)).status, 403)

    await client.query("UPDATE pg_temp.users SET role = 'admin' WHERE id = $1", [created.user.id])
    const login = await post('/api/auth/login', credentials)
    assert.equal(login.status, 200)
    const promoted = await login.json()
    assert.equal(promoted.user.role, 'admin')
    assert.equal((await post('/admin', {}, promoted.token)).status, 204)
    assert.equal((await post('/admin', {})).status, 401)
  } finally {
    server?.close()
    client?.release()
    await pool.end()
  }
})
