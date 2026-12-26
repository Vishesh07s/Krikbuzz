import { startInningsSummaryWorker } from './innings-summary-worker.js'
import { startCommentaryWorker } from './commentary-worker.js'
import express from 'express'
import dotenv from 'dotenv'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { matchesRouter } from './matches.js'
import { askRouter } from './ask.js'
import { chatRouter } from './chat.js'
import { predictionsRouter } from './predictions.js'
import { startPrimaryDemo } from './simulator-primary.js'
import { attachLiveFeed } from './live.js'
import { connectRedisLive } from './redis-live.js'
import { signupRouter } from './signup.js'
import { requireAuth, requireAdmin } from './require-auth.js'

dotenv.config()

const rawPort = process.env.PORT ?? '3000'
if (!/^\d+$/.test(rawPort) || Number(rawPort) > 65535) {
  throw new Error('PORT must be an integer from 0 to 65535')
}
const port = Number(rawPort)
const host = process.env.HOST?.trim() || '0.0.0.0'

const app = express()
let simulator
let liveFeed
const { pool } = process.env.DATABASE_URL?.trim() ? await import('./db.js') : {}

const redisUrl = process.env.REDIS_URL?.trim()
const redis = pool && redisUrl ? await connectRedisLive({
  url: redisUrl,
  channel: process.env.REDIS_CHANNEL?.trim() || 'krikbuzz:live',
  onFrame: frame => liveFeed?.receiveFrame(frame),
  onDisconnect: () => liveFeed?.disconnectClients()
}) : null

if (pool) app.use('/api/matches', matchesRouter(pool), askRouter(pool), chatRouter(pool, {
  canPost: () => simulator?.isPrimary() && (!redis || redis.isReady()),
  onMessage: (matchId, message) => liveFeed.publishChat(matchId, message)
}))
else app.get('/api/matches', (req, res) => res.status(503).json({ error: 'Database is not configured' }))

if (pool && process.env.JWT_SECRET?.length >= 32) {
  app.use('/api/auth', signupRouter(pool, process.env.JWT_SECRET))
  app.use('/api/matches', predictionsRouter(pool, process.env.JWT_SECRET))
  app.post('/api/matches/:id/simulate', requireAuth(process.env.JWT_SECRET), requireAdmin, async (req, res) => {
    try {
      const ball = await simulator.simulate(req.params.id)
      return res.status(201).json({ ball })
    } catch (error) {
      if (error.code === 'MATCH_NOT_FOUND') return res.status(404).json({ error: 'Match not found' })
      if (error.code === 'SIMULATOR_STANDBY') return res.status(503).json({ error: 'Simulator is on standby' })
      return res.status(500).json({ error: 'Simulation failed' })
    }
  })
} else {
  app.post('/api/auth/signup', (req, res) => {
    res.status(503).json({ error: 'Signup is not configured' })
  })
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' })
})

app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found' }))

const clientDist = fileURLToPath(new URL('../../client/dist/', import.meta.url))
app.use(express.static(clientDist, { index: false }))
app.get('/{*path}', (req, res, next) => {
  if (req.path === '/ws' || req.path.startsWith('/assets/') ||
      extname(req.path) || !req.accepts('html')) return next()

  // Keep the entry document fresh so it points to the current hashed assets.
  return res.sendFile('index.html', { root: clientDist, cacheControl: false, headers: { 'Cache-Control': 'no-cache' } })
})

const server = app.listen(port, host, (error) => {
  if (error) throw error
  if (pool) {
    liveFeed = attachLiveFeed(server, pool, {
      canSubscribe: redis ? redis.isReady : () => simulator.isPrimary(),
      publishFrame: redis?.publish
    })
    simulator = startPrimaryDemo(pool, { onBall: liveFeed.publishBall })
    const stopCommentary = startCommentaryWorker(pool, simulator.isPrimary, {
      onCommentary: liveFeed.publishCommentary
    })
    const stopSummaries = startInningsSummaryWorker(pool, simulator.isPrimary)
    if (redis) server.once('close', redis.close)
    server.once('close', stopSummaries)
    server.once('close', stopCommentary)
    server.once('close', simulator.stop)
  }
  console.log(`Server listening on port ${server.address().port}`)
})
