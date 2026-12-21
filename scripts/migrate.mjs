import { readdir, readFile } from 'node:fs/promises'
import { pool } from '../server/src/db.js'

const migrations = new URL('../server/db/migrations/', import.meta.url)
const seed = new URL('../server/db/seed/demo.sql', import.meta.url)

async function migrate() {
  const files = (await readdir(migrations)).filter(name => /^\d+_.+\.sql$/.test(name)).sort()
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // Serialize migration commands targeting this database.
    await client.query('SELECT pg_advisory_xact_lock(739228, 1)')
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (filename TEXT PRIMARY KEY)')
    const { rows } = await client.query('SELECT filename FROM schema_migrations')
    const applied = new Set(rows.map(row => row.filename))

    for (const filename of files) {
      if (applied.has(filename)) continue
      await client.query(await readFile(new URL(filename, migrations), 'utf8'))
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename])
    }

    await client.query(await readFile(seed, 'utf8'))
    await client.query('COMMIT')
    console.log('Database ready')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

try {
  await migrate()
} catch (error) {
  console.error('Migration failed', error.code ?? error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
