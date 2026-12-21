import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handoff, handoffSnapshot, summarize, counts, incidentSla } from '../client/metrics.js'

const sample = {
  _id: 4,
  title: 'Delayed mail',
  service: 'Notifications',
  status: 'Open',
  priority: 'P3',
  owner: '',
  lastNote: 'Looking at job queue',
  createdAt: '2026-11-16T16:00:00Z',
  updatedAt: '2026-11-16T16:12:00Z',
}
const closed = {
  ...sample,
  _id: 5,
  title: 'Old alert',
  priority: 'P1',
  status: 'Resolved',
  resolvedAt: '2026-11-16T16:30:00Z',
}

// A resolved P2 (excluded from all counts)
const closedP2 = {
  ...sample,
  _id: 7,
  title: 'Old payment',
  priority: 'P2',
  status: 'Resolved',
  resolvedAt: '2026-11-16T17:45:00Z',
}

// Unassigned P2
const unassignedP2 = {
  ...sample,
  _id: 8,
  title: 'Unassigned high',
  priority: 'P2',
  owner: '',
}

test('summary ignores active durations and closed P1s in critical count', () => {
  assert.equal(summarize([]).mean, '—')
  const result = summarize([sample, closed, closedP2])
  assert.deepEqual(result.pending, [sample])
  assert.equal(result.critical.length, 0)
  assert.equal(result.mean, '1h 8m')
})

test('counts exclude resolved incidents from every count', () => {
  const items = [sample, unassignedP2, closed, closedP2]
  const summary = counts(items)
  assert.equal(summary.active, 2)
  assert.equal(summary.p1, 0)
  assert.equal(summary.p2, 1)
  assert.equal(summary.unassigned, 2)
})

test('counts include unassigned incidents and P1/P2 of mixed priorities', () => {
  const items = [
    sample, // P3, unassigned
    unassignedP2, // P2, unassigned
    {
      ...sample,
      _id: 9,
      title: 'Outage',
      priority: 'P1',
      owner: 'Ada',
    },
  ]
  const summary = counts(items)
  assert.equal(summary.active, 3)
  assert.equal(summary.p1, 1)
  assert.equal(summary.p2, 1)
  assert.equal(summary.unassigned, 2)
})

test('counts handle empty and fully resolved datasets', () => {
  assert.deepEqual(counts([]), { pending: [], active: 0, p1: 0, p2: 0, unassigned: 0 })
  assert.deepEqual(counts([closed, closedP2]), {
    pending: [],
    active: 0,
    p1: 0,
    p2: 0,
    unassigned: 0,
  })
})

test('handoff orders by priority, includes latest updates and omits closed incidents', () => {
  const critical = {
    ...sample,
    _id: 1,
    priority: 'P1',
    title: 'Outage',
    lastNote: '',
    description: 'Check API',
  }
  const text = handoff([sample, closed, critical])
  assert.ok(text.indexOf('Outage') < text.indexOf('Delayed mail'))
  assert.match(text, /Check API/)
  assert.match(text, /Looking at job queue/)
  assert.match(text, /Unassigned/)
  assert.doesNotMatch(text, /Old alert/)
})

test('handoff text contains the complete summary and no duplicate headings/counts', () => {
  const snapshot = handoffSnapshot([sample, unassignedP2, closed])
  const text = snapshot.text
  assert.match(text, /Active: 2 \| Critical \(P1\): 0 \| High Priority \(P2\): 1 \| Unassigned: 2/)
  assert.equal(text.match(/IncidentFlow · Shift handoff/g).length, 1)
  assert.equal(text.match(/Active:/g).length, 1)
  assert.match(text, /Unassigned: 2/)
  assert.equal(snapshot.summary.active, 2)
  assert.equal(snapshot.summary.p1, 0)
  assert.equal(snapshot.summary.p2, 1)
  assert.equal(snapshot.summary.unassigned, 2)
})

test('handoff text handles empty dataset gracefully', () => {
  const snapshot = handoffSnapshot([])
  assert.match(
    snapshot.text,
    /Active: 0 \| Critical \(P1\): 0 \| High Priority \(P2\): 0 \| Unassigned: 0/,
  )
  assert.equal(snapshot.summary.active, 0)
})

test('priority ordering and newest-first ordering within equal priorities', () => {
  const olderP2 = {
    ...sample,
    _id: 10,
    title: 'Older P2',
    priority: 'P2',
    updatedAt: '2026-11-16T16:00:00Z',
  }
  const newerP2 = {
    ...sample,
    _id: 11,
    title: 'Newer P2',
    priority: 'P2',
    updatedAt: '2026-11-16T16:12:00Z',
  }
  const critical = {
    ...sample,
    _id: 1,
    priority: 'P1',
    title: 'Outage',
    updatedAt: '2026-11-16T16:00:00Z',
  }
  const text = handoff([olderP2, newerP2, critical])
  // P1 before P2
  assert.ok(text.indexOf('Outage') < text.indexOf('Newer P2'))
  // Newer P2 before older P2
  assert.ok(text.indexOf('Newer P2') < text.indexOf('Older P2'))
})

test('incident details and note fallback are preserved', () => {
  const text = handoff([sample])
  assert.match(text, /Notifications \| Open \| Unassigned \|/)
  assert.match(text, /Looking at job queue/)
})

test('input array remains unchanged', () => {
  const items = [sample, unassignedP2, closed, closedP2]
  const before = JSON.stringify(items)
  handoffSnapshot(items)
  handoff(items)
  assert.equal(JSON.stringify(items), before)
})

const reported = Date.parse(sample.createdAt)
const minute = 60_000

for (const [priority, warningMinutes, targetMinutes] of [
  ['P1', 48, 60],
  ['P2', 192, 240],
  ['P3', 576, 720],
  ['P4', 1152, 1440],
]) {
  test(priority + ' changes state exactly at 80% and 100% of its target', () => {
    const item = { ...sample, priority }
    const warning = reported + warningMinutes * minute
    const deadline = reported + targetMinutes * minute
    assert.equal(incidentSla(item, warning - 1).state, 'onTrack')
    assert.equal(incidentSla(item, warning).state, 'atRisk')
    assert.equal(incidentSla(item, warning + 1).state, 'atRisk')
    assert.equal(incidentSla(item, deadline - 1).state, 'atRisk')
    assert.equal(incidentSla(item, deadline).state, 'overdue')
    assert.equal(incidentSla(item, deadline + 1).state, 'overdue')
  })
}

test('age shows completed minutes and never rounds up to the deadline', () => {
  const item = { ...sample, priority: 'P1' }
  assert.equal(incidentSla(item, reported + 60 * minute - 1).age, '59m')
  assert.equal(incidentSla(item, reported + 60 * minute).age, '1h')
  assert.equal(incidentSla(item, reported + 65 * minute).age, '1h 5m')
})

test('resolution hides the indicator and reopening keeps the original report time', () => {
  const now = reported + 90 * minute
  assert.equal(incidentSla(closed, now), null)
  const reopened = {
    ...closed,
    status: 'Investigating',
    resolvedAt: null,
    updatedAt: new Date(now).toISOString(),
  }
  assert.deepEqual(incidentSla(reopened, now), { state: 'overdue', age: '1h 30m', hours: 1 })
})

test('changing priority changes the target without changing age or mutating the incident', () => {
  const item = Object.freeze({ ...sample, priority: 'P2' })
  const now = reported + 200 * minute
  assert.deepEqual(incidentSla(item, now), { state: 'atRisk', age: '3h 20m', hours: 4 })
  assert.deepEqual(incidentSla({ ...item, priority: 'P3' }, now), {
    state: 'onTrack',
    age: '3h 20m',
    hours: 12,
  })
})

test('invalid timestamps and unknown priorities have no indicator', () => {
  for (const createdAt of [undefined, null, '', 'invalid', 0, []]) {
    assert.equal(incidentSla({ ...sample, createdAt }, reported), null)
  }
  assert.equal(incidentSla(sample, NaN), null)
  assert.equal(incidentSla({ ...sample, priority: 'P9' }, reported), null)
})

test('a report ahead of the local clock has a minimum age of zero', () => {
  assert.deepEqual(incidentSla(sample, reported - minute), {
    state: 'onTrack',
    age: '<1m',
    hours: 12,
  })
})

test('custom targets update the warning and deadline at exact millisecond boundaries', () => {
  const hours = { P1: 2, P2: 6, P3: 18, P4: 48 }
  for (const [priority, target] of Object.entries(hours)) {
    const item = { ...sample, priority }
    const warning = reported + target * 48 * minute
    const deadline = reported + target * 60 * minute
    assert.equal(incidentSla(item, warning - 1, hours).state, 'onTrack')
    assert.equal(incidentSla(item, warning, hours).state, 'atRisk')
    assert.equal(incidentSla(item, deadline - 1, hours).state, 'atRisk')
    assert.equal(incidentSla(item, deadline, hours).state, 'overdue')
  }
})

test('changing targets preserves elapsed time, default behaviour and resolved rows', () => {
  const item = Object.freeze({ ...sample, priority: 'P2' })
  const now = reported + 214 * minute
  const hours = Object.freeze({ P1: 1, P2: 6, P3: 12, P4: 24 })
  assert.deepEqual(incidentSla(item, now, hours), { state: 'onTrack', age: '3h 34m', hours: 6 })
  assert.equal(incidentSla(closed, now, hours), null)
  assert.deepEqual(incidentSla(item, now), { state: 'atRisk', age: '3h 34m', hours: 4 })
})
