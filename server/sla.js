import { z } from 'zod'
import { canManageSla } from '../shared/access.js'
import { defaultHours, targetError } from '../shared/sla.js'
import { priorities } from '../shared/workflow.js'
import { ApiError } from './domain.js'

const update = z.strictObject({
  version: z.number().int().nonnegative(),
  hours: z.record(z.enum(Object.keys(priorities)), z.number()),
})

export function installSlaSettings(app, db) {
  const settings = db.collection('settings')
  const path = '/api/settings/sla'

  app.get(path, async (_req, res) => {
    const current = await settings.findOne(
      { _id: 'sla' },
      { projection: { _id: 0, version: 1, hours: 1, updatedAt: 1, updatedBy: 1 } },
    )
    res.json(current ?? { version: 0, hours: defaultHours })
  })

  app.put(path, async (req, res) => {
    if (!canManageSla(req.user.role)) throw new ApiError(403, 'Only admins can change SLA targets.')
    const { version, hours } = update.parse(req.body)
    const problem = targetError(hours)
    if (problem) throw new ApiError(422, problem)

    const next = { hours, version: version + 1, updatedBy: req.user.name, updatedAt: new Date() }
    // Version zero represents defaults. Only the first save may create the document.
    try {
      const result = await settings.replaceOne(
        { _id: 'sla', version },
        { _id: 'sla', ...next },
        { upsert: version === 0 },
      )
      if (result.matchedCount || result.upsertedCount) return res.json(next)
    } catch (error) {
      // Concurrent first saves compete for the same unique _id.
      if (version !== 0 || error.code !== 11000) throw error
    }
    throw new ApiError(409, 'SLA targets changed. Load the latest settings before saving.')
  })
}
