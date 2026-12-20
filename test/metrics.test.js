import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handoff, handoffSnapshot, summarize, counts } from '../client/metrics.js'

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
