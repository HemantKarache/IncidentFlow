import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handoff, summarize } from '../client/metrics.js'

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

test('summary ignores active durations and closed P1s in critical count', () => {
  assert.equal(summarize([]).mean, '—')
  const result = summarize([
    sample,
    closed,
    { ...closed, _id: 6, resolvedAt: '2026-11-16T17:45:00Z' },
  ])
  assert.deepEqual(result.pending, [sample])
  assert.equal(result.critical.length, 0)
  assert.equal(result.mean, '1h 8m')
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
