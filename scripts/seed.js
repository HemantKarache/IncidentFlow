import { existsSync } from 'node:fs'
import { connect } from '../server/store.js'
import { seedIfEmpty } from '../server/sample.js'

if (existsSync('.env')) process.loadEnvFile()
if (!process.env.MONGODB_URI) throw new Error('Set MONGODB_URI in .env first.')
const { db, close } = await connect(
  process.env.MONGODB_URI,
  process.env.MONGODB_DB || 'incidentflow',
)
try {
  console.log(
    (await seedIfEmpty(db))
      ? 'Sample incidents inserted.'
      : 'Database already initialized. No changes.',
  )
} finally {
  await close()
}
