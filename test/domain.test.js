import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changeFor, createIncident } from '../server/domain.js'
import { transitions } from '../shared/workflow.js'

const input = {
  title: '  Login failure  ',
  service: 'Web App',
  priority: 'P1',
  owner: '',
  description: '',
}
test('trims text and sets initial status on the server', () => {
  const incident = createIncident(input)
  assert.equal(incident.title, 'Login failure')
  assert.equal(incident.status, 'Open')
  assert.equal(incident.history.length, 1)
  assert.throws(() => createIncident({ ...input, status: 'Resolved' }))
})

test('only the five intended state changes are allowed', () => {
  const legal = new Set([
    'Open-Investigating',
    'Investigating-Monitoring',
    'Monitoring-Investigating',
    'Monitoring-Resolved',
    'Resolved-Investigating',
  ])
  for (const status of Object.keys(transitions)) {
    for (const to of Object.keys(transitions)) {
      const change = () =>
        changeFor(
          { ...createIncident(input), status },
          {
            kind: 'transition',
            version: 1,
            to,
            text: 'Reviewed the logs.',
            ...(to === 'Resolved' && { rootCause: 'Invalid configuration.' }),
          },
        )
      if (legal.has(status + '-' + to)) assert.equal(change().changes.status, to)
      else assert.throws(change, { status: 422 })
    }
  }
})

test('blank notes, missing root causes and no-op edits do not create events', () => {
  const item = { ...createIncident(input), status: 'Monitoring' }
  assert.throws(() => changeFor(item, { kind: 'note', version: 1, text: ' ' }))
  assert.throws(
    () => changeFor(item, { kind: 'transition', version: 1, to: 'Resolved', text: 'Fixed.' }),
    /root cause/,
  )
  assert.throws(() => changeFor(item, { kind: 'edit', version: 1, fields: input }), /No changes/)
})
