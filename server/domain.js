import { z } from 'zod'
import { priorities, services, transitions } from '../shared/workflow.js'

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const line = max =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^\r\n]*$/, 'Use a single line.')
const note = z.string().trim().min(1, 'Write a short update.').max(1000)
const version = z.number().int().min(1)
export const fields = z.strictObject({
  title: line(100).min(5, 'Use at least 5 characters.'),
  service: z.enum(services),
  priority: z.enum(Object.keys(priorities)),
  owner: line(50),
  description: z.string().trim().max(1500),
})

export const command = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('edit'), version, fields }),
  z.strictObject({ kind: z.literal('note'), version, text: note }),
  z.strictObject({
    kind: z.literal('transition'),
    version,
    to: z.enum(Object.keys(transitions)),
    text: note,
    rootCause: note.optional(),
  }),
])

export function createIncident(input, now = new Date()) {
  return {
    ...fields.parse(input),
    status: 'Open',
    version: 1,
    createdAt: now,
    updatedAt: now,
    resolvedAt: null,
    rootCause: '',
    resolution: '',
    lastNote: '',
    history: [{ title: 'Incident reported', text: input.description.trim(), at: now }],
  }
}

// The caller must save these changes and the event in one conditional write.
export function changeFor(current, input, now = new Date()) {
  const action = command.parse(input)
  if (current.version !== action.version) throw conflict()
  const changes = { updatedAt: now }
  let event
  if (action.kind === 'transition') {
    const { to, text, rootCause } = action
    if (!transitions[current.status].includes(to)) {
      throw new ApiError(422, 'Cannot move from ' + current.status + ' to ' + to + '.')
    }
    if (to === 'Resolved' && !rootCause) throw new ApiError(422, 'A root cause is required.')
    if (to !== 'Resolved' && rootCause) throw new ApiError(422, 'Set the root cause at resolution.')
    const resolved = to === 'Resolved'
    Object.assign(changes, {
      status: to,
      lastNote: text,
      resolvedAt: resolved ? now : null,
      rootCause: rootCause || '',
      resolution: resolved ? text : '',
    })
    event = {
      title:
        current.status === 'Resolved' ? 'Reopened for investigation' : current.status + ' → ' + to,
      text,
      at: now,
      ...(rootCause && { rootCause }),
    }
  } else {
    if (current.status === 'Resolved')
      throw new ApiError(422, 'Reopen the incident before updating it.')
    if (action.kind === 'note') {
      changes.lastNote = action.text
      event = { title: 'Update added', text: action.text, at: now }
    } else {
      const keys = Object.keys(action.fields).filter(key => action.fields[key] !== current[key])
      if (!keys.length) throw new ApiError(422, 'No changes to save.')
      Object.assign(changes, action.fields)
      const details = keys.map(key =>
        key === 'description'
          ? 'Description updated'
          : key[0].toUpperCase() +
            key.slice(1) +
            ': ' +
            (current[key] || 'Unassigned') +
            ' → ' +
            (changes[key] || 'Unassigned'),
      )
      event = { title: 'Details changed', text: details.join('\n'), at: now }
    }
  }
  return { changes, event }
}

export function conflict() {
  return new ApiError(
    409,
    'This incident changed in another window. Load the latest version before retrying.',
  )
}
