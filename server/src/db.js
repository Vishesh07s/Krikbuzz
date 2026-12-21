import dotenv from 'dotenv'
import { Pool } from 'pg'

dotenv.config({ quiet: true })

if (!process.env.DATABASE_URL?.trim()) {
  throw new Error('DATABASE_URL is required')
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000
})

pool.on('error', () => {
  console.error('An idle PostgreSQL connection failed')
})
