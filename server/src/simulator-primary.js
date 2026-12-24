import { startDemo } from './simulator.js'

// This session must also execute the writes it protects.
const lockSql = 'SELECT pg_try_advisory_lock(739228, 2) AS acquired'

export function startPrimaryDemo(pool, options) {
  let primary

  function discard(client) {
    if (primary === client) primary = undefined
    client.release(true)
  }

  const writer = {
    async connect() {
      if (!primary) {
        const candidate = await pool.connect()
        let acquired
        try {
          const { rows } = await candidate.query(lockSql)
          acquired = rows[0].acquired
        } catch (error) {
          discard(candidate)
          throw error
        }
        if (!acquired) {
          candidate.release()
          throw Object.assign(new Error('Simulator is on standby'), { code: 'SIMULATOR_STANDBY' })
        }

        primary = candidate
        candidate.once('error', () => {
          if (primary === candidate) discard(candidate)
        })
      }

      const client = primary
      return { query: client.query.bind(client), release() {} }
    }
  }

  const simulator = startDemo(writer, options)
  return {
    simulate: simulator.simulate,
    isPrimary: () => Boolean(primary),
    async stop() {
      await simulator.stop()
      if (primary) discard(primary)
    }
  }
}
