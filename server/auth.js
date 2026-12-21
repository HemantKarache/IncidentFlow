import { randomBytes } from 'node:crypto'
import { credentials, demoAccounts, matchesPassword } from './accounts.js'
import { ApiError } from './domain.js'
import { canEditIncidents, roles } from '../shared/access.js'

const lifetime = 8 * 60 * 60 * 1000
const cookie = 'incidentflow_session'
const attributes = req => ({ path: '/api', sameSite: 'strict', httpOnly: true, secure: req.secure })

function publicUser({ _id, name, role }) {
  return { email: _id, name, role }
}

// One local server process. Session tokens and failed attempts expire on restart.
export function installAuth(app, db, { demo = false, now = Date.now } = {}) {
  const accounts = db.collection(demo ? 'demoUsers' : 'users')
  const sessions = new Map()
  const attempts = new Map()

  app.use('/api', async (req, res, next) => {
    const token = req.get('Cookie')?.match(/(?:^|;\s*)incidentflow_session=([\w-]+)(?:;|$)/)?.[1]
    const session = sessions.get(token)
    if (session && session.expires > now()) {
      const account = await accounts.findOne({ _id: session.email })
      if (account && account.salt === session.salt && roles.includes(account.role)) {
        req.user = publicUser(account)
      }
    }
    if (!req.user) sessions.delete(token)
    req.sessionToken = token
    next()
  })

  app.get('/api/session', (req, res) => {
    res.json({ user: req.user ?? null, demoAccounts: demo ? demoAccounts : [] })
  })

  app.post('/api/session', async (req, res) => {
    const { email, password } = credentials.parse(req.body)
    const time = now()
    for (const [key, entry] of attempts) if (entry.until <= time) attempts.delete(key)
    const keys = ['ip:' + req.ip, 'account:' + email]
    for (const key of keys) {
      const limit = key.startsWith('ip:') ? 20 : 5
      if ((attempts.get(key)?.count ?? 0) >= limit || attempts.size >= 2048) {
        throw new ApiError(429, 'Too many sign-in attempts. Try again in a minute.')
      }
    }
    const pending = keys.map(key => {
      const entry = attempts.get(key) ?? { count: 0, until: time + 60000 }
      entry.count++
      attempts.set(key, entry)
      return entry
    })
    const account = await accounts.findOne({ _id: email })
    if (!(await matchesPassword(account, password)) || !roles.includes(account.role)) {
      throw new ApiError(401, 'Incorrect email or password.')
    }
    for (const entry of pending) entry.count--
    sessions.delete(req.sessionToken)
    for (const [key, session] of sessions) if (session.expires <= now()) sessions.delete(key)
    if (sessions.size >= 1000) throw new ApiError(503, 'Too many active sessions. Try again later.')
    const token = randomBytes(32).toString('base64url')
    sessions.set(token, { email, salt: account.salt, expires: now() + lifetime })
    res.cookie(cookie, token, { ...attributes(req), maxAge: lifetime })
    res.json({ user: publicUser(account) })
  })

  app.delete('/api/session', (req, res) => {
    sessions.delete(req.sessionToken)
    res.clearCookie(cookie, attributes(req))
    res.json({ user: null })
  })

  app.use('/api', (req, res, next) => {
    if (!req.user) throw new ApiError(401, 'Your session ended. Sign in again.')
    next()
  })
}

export function requireEditor(req, res, next) {
  if (!canEditIncidents(req.user.role)) throw new ApiError(403, 'Viewer access is read-only.')
  next()
}
