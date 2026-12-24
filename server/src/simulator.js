import { recordDelivery } from './deliveries.js'

export function startDemo(pool, { intervalMs = 2500, onBall } = {}) {
  let stopped = false
  let timer
  let queued = Promise.resolve()

  function simulate(matchId = 'demo') {
    if (stopped) return Promise.reject(Object.assign(new Error('Simulator stopped'), { code: 'SIMULATOR_STANDBY' }))
    // Keep the transaction and its publication in the same queue slot.
    const result = queued.then(async () => {
      const ball = await recordDelivery(pool, matchId, null, { loopDemo: true })
      try {
        onBall?.(ball)
      } catch (error) {
        console.error('Demo publish failed', error.code ?? error.message)
      }
      return ball
    })
    queued = result.catch(() => {})
    return result
  }

  async function tick() {
    const start = Date.now()
    try {
      await simulate()
    } catch (error) {
      if (error.code !== 'SIMULATOR_STANDBY') console.error('Demo delivery failed', error.code ?? error.message)
    } finally {
      if (!stopped) timer = setTimeout(tick, Math.max(0, intervalMs - (Date.now() - start)))
    }
  }

  timer = setTimeout(tick, 0)
  function stop() {
    stopped = true
    clearTimeout(timer)
    return queued
  }
  return { simulate, stop }
}
