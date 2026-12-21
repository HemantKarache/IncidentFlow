import { defaultHours } from '../shared/sla.js'
import { ticket } from '../shared/workflow.js'

export const active = item => item.status !== 'Resolved'
export const resolutionTime = item => Date.parse(item.resolvedAt) - Date.parse(item.createdAt)

export function duration(ms) {
  return formatMinutes(Math.round(ms / 60000))
}

function formatMinutes(minutes) {
  if (minutes < 1) return '<1m'
  if (minutes < 60) return minutes + 'm'
  return Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + (minutes % 60) + 'm' : '')
}

// Use the same threshold for the settings preview and the live board.
export const warningTime = hours => hours * 60 * 60 * 1000 * 0.8

export function incidentSla(item, now, targetHours = defaultHours) {
  if (!active(item) || typeof item.createdAt !== 'string') return null
  const hours = targetHours[item.priority]
  const start = Date.parse(item.createdAt)
  if (!Number.isFinite(hours) || !Number.isFinite(start) || !Number.isFinite(now)) return null

  // Reopening keeps the original report time. Only the current priority sets the target.
  const elapsed = Math.max(0, now - start)
  const target = hours * 60 * 60 * 1000
  let state = 'onTrack'
  if (elapsed >= target) state = 'overdue'
  else if (elapsed >= warningTime(hours)) state = 'atRisk'

  // Show only completed minutes so the displayed age never reaches a threshold early.
  return { state, age: formatMinutes(Math.floor(elapsed / 60000)), hours }
}

export function relative(date, now = Date.now()) {
  const min = Math.floor((now - Date.parse(date)) / 60000)
  if (min < 1) return 'Just now'
  if (min < 60) return min + 'm ago'
  if (min < 1440) return Math.floor(min / 60) + 'h ago'
  return Math.floor(min / 1440) + 'd ago'
}

export const dateTime = date =>
  new Date(date).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

export function summarize(items) {
  const pending = items.filter(active)
  const resolved = items.filter(item => !active(item))
  const critical = pending.filter(item => item.priority === 'P1')
  const average = resolved.length
    ? resolved.reduce((total, item) => total + resolutionTime(item), 0) / resolved.length
    : null
  return { pending, resolved, critical, mean: average === null ? '—' : duration(average) }
}

// Counts used by the handoff summary. Reuses the existing active()
// helper, so resolved incidents are excluded from every count.
export function counts(items) {
  const pending = items.filter(active)
  return {
    pending,
    active: pending.length,
    p1: pending.filter(item => item.priority === 'P1').length,
    p2: pending.filter(item => item.priority === 'P2').length,
    unassigned: pending.filter(item => !item.owner).length,
  }
}

export function handoffSnapshot(items, date = new Date()) {
  const { pending, active: total, p1, p2, unassigned } = counts(items)
  const ordered = pending.sort((a, b) => {
    const byPriority = a.priority.localeCompare(b.priority)
    if (byPriority !== 0) return byPriority
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  })
  const summaryLine = `Active: ${total} | Critical (P1): ${p1} | High Priority (P2): ${p2} | Unassigned: ${unassigned}`
  const heading = ['IncidentFlow · Shift handoff', date.toLocaleString(), summaryLine]
  const lines = ordered.map(item =>
    [
      [item.priority, ticket(item._id), item.title].join(' · '),
      [item.service, item.status, item.owner || 'Unassigned', dateTime(item.updatedAt)].join(' | '),
      item.lastNote || item.description || 'Awaiting the first update.',
    ].join('\n'),
  )
  return {
    text: [heading.join('\n'), ...lines].join('\n\n'),
    summary: { active: total, p1, p2, unassigned },
  }
}

export function handoff(items, date = new Date()) {
  return handoffSnapshot(items, date).text
}
