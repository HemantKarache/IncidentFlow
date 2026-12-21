import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { connect } from '../server/store.js'
import { addAccount } from '../server/accounts.js'

if (existsSync('.env')) process.loadEnvFile()
const [email, role, name] = process.argv.slice(2)
let connection
try {
  if (!process.env.MONGODB_URI) throw new Error('Set MONGODB_URI in .env first.')
  connection = await connect(process.env.MONGODB_URI, process.env.MONGODB_DB || 'incidentflow')
  const password = randomBytes(24).toString('base64url')
  await addAccount(connection.db.collection('users'), { email, name, role, password })
  console.log('Save this password privately. It is shown once.\n' + password)
} catch (error) {
  if (error.code === 11000) console.error('That email is already registered.')
  else if (error.name === 'ZodError')
    console.error(
      'Use npm run user:add -- you@example.com Engineer "Your name" with Admin, Engineer or Viewer.',
    )
  else console.error(error.name === 'Error' ? error.message : 'Check your MongoDB connection.')
  process.exitCode = 1
} finally {
  await connection?.close()
}
