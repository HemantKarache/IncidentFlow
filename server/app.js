import express from 'express'
import { ZodError } from 'zod'
import { installAuth, requireEditor } from './auth.js'
import { ApiError } from './domain.js'
import { installSlaSettings } from './sla.js'
import { incidentStore } from './store.js'

function incidentId(req) {
  const { id } = req.params
  if (!/^[1-9]\d{0,12}$/.test(id)) throw new ApiError(400, 'Invalid incident ID.')
  return Number(id)
}

export function createApp(db, options) {
  const app = express()
  const store = incidentStore(db)
  app.disable('x-powered-by')
  app.use(
    '/api',
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      if (['POST', 'PATCH', 'PUT'].includes(req.method) && !req.is('application/json')) {
        throw new ApiError(415, 'Send a JSON body.')
      }
      const origin = req.get('Origin')
      if (
        (origin && origin !== req.protocol + '://' + req.get('Host')) ||
        ['cross-site', 'same-site'].includes(req.get('Sec-Fetch-Site'))
      )
        throw new ApiError(403, 'Cross-site request denied.')
      next()
    },
    express.json({ limit: '16kb' }),
  )

  installAuth(app, db, options)
  installSlaSettings(app, db)
  app.get('/api/incidents', async (_req, res) => res.json(await store.list()))
  app.get('/api/incidents/:id', async (req, res) => res.json(await store.get(incidentId(req))))
  app.post('/api/incidents', requireEditor, async (req, res) => {
    const created = await store.create(req.body, req.user.name)
    res
      .status(201)
      .location('/api/incidents/' + created._id)
      .json(created)
  })
  app.patch('/api/incidents/:id', requireEditor, async (req, res) => {
    res.json(await store.update(incidentId(req), req.body, req.user.name))
  })
  app.use('/api', () => {
    throw new ApiError(404, 'Unknown API endpoint.')
  })
  app.use((error, _req, res, _next) => {
    if (error instanceof ZodError) {
      const issue = error.issues[0]
      const label = issue.path.at(-1) || 'Input'
      return res.status(422).json({ error: label + ': ' + issue.message })
    }
    if (error.type === 'entity.parse.failed')
      return res.status(400).json({ error: 'Invalid JSON.' })
    if (error.type === 'entity.too.large')
      return res.status(413).json({ error: 'Request too large.' })
    if (error instanceof ApiError) return res.status(error.status).json({ error: error.message })
    console.error('Request failed:', error.name)
    res.status(500).json({ error: 'Could not complete the request. Please retry.' })
  })
  return app
}
