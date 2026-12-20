import { ticket } from '../shared/workflow.js'

export const active = item => item.status !== 'Resolved'
export const resolutionTime = item => Date.parse(item.resolvedAt) - Date.parse(item.createdAt)

export function duration(ms) {
  const minutes = Math.round(ms / 60000)
  if (minutes < 1) return '<1m'
  if (minutes < 60) return minutes + 'm'
  return Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + (minutes % 60) + 'm' : '')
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
