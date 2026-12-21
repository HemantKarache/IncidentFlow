import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'
import { roles } from '../shared/access.js'

const derive = promisify(scrypt)
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const email = z.string().trim().toLowerCase().max(254).email()
const profile = z.strictObject({
  email,
  name: z.string().trim().min(1).max(50),
  role: z.enum(roles),
})
export const credentials = z.strictObject({
  email,
  password: z.string().min(1).max(256),
})

// These public fixtures belong only to the local, fictional demo.
export const demoAccounts = [
  { email: 'admin@example.com', name: 'Maya Chen', role: 'Admin', password: 'Demo-Admin-Only!' },
  {
    email: 'engineer@example.com',
    name: 'Ari Singh',
    role: 'Engineer',
    password: 'Demo-Engineer-Only!',
  },
  { email: 'viewer@example.com', name: 'Noah Park', role: 'Viewer', password: 'Demo-Viewer-Only!' },
]

export async function addAccount(collection, { password, ...input }) {
  const { email: _id, name, role } = profile.parse(input)
  z.string().min(15).max(256).parse(password)
  const salt = randomBytes(16).toString('hex')
  const hash = await derive(password, salt, 32, options)
  await collection.insertOne({ _id, name, role, salt, hash: hash.toString('hex') })
}

export async function seedDemoAccounts(db) {
  const users = db.collection('demoUsers')
  for (const account of demoAccounts) {
    if (!(await users.findOne({ _id: account.email }))) await addAccount(users, account)
  }
}

export async function matchesPassword(account, password) {
  // Do the same expensive work for unknown addresses.
  const salt = account?.salt ?? randomBytes(16).toString('hex')
  const actual = await derive(password, salt, 32, options)
  return !!account && timingSafeEqual(actual, Buffer.from(account.hash, 'hex'))
}
