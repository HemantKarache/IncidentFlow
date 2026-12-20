import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { localMongo } from '../server/local.js'
import { connect } from '../server/store.js'
import { createApp } from '../server/app.js'
import { seedIfEmpty } from '../server/sample.js'

let mongo, connection, server, url
const input = {
  title: 'Gateway unavailable',
  service: 'API Gateway',
  owner: '',
  priority: 'P1',
  description: '502 responses',
}

before(async () => {
  mongo = await localMongo()
  connection = await connect(mongo.getUri(), 'isolated_test')
  server = createApp(connection.db).listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = 'http://127.0.0.1:' + server.address().port + '/api/incidents'
})

after(async () => {
  server?.close()
  await connection?.close()
  await mongo?.stop()
})

async function request(path = '', method = 'GET', body) {
  const result = await fetch(url + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: result.status, data: await result.json() }
}

test('seed is repeat-safe and list excludes full history', async () => {
  assert.equal(await seedIfEmpty(connection.db), true)
  assert.equal(await seedIfEmpty(connection.db), false)
  const { data } = await request()
  assert.ok(data.length > 0)
  assert.equal(data[0].history, undefined)
  assert.ok(data.every((row, i) => i === 0 || data[i - 1].updatedAt >= row.updatedAt))
})

test('rejects malformed IDs, unknown records, bad JSON, invalid priorities and hidden fields', async () => {
  assert.equal((await request('/not-an-id')).status, 400)
  assert.equal((await request('/999999')).status, 404)
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{',
  })
  assert.equal(response.status, 400)
  assert.equal((await fetch(url, { method: 'POST', body: 'text' })).status, 415)
  for (const bad of [
    { title: '   ' },
    { priority: 'P8' },
    { version: 20 },
    { owner: { name: 'Ada' } },
  ]) {
    assert.equal((await request('', 'POST', { ...input, ...bad })).status, 422)
  }
})

test('report, assign, investigate, monitor, resolve and reopen with durable history', async () => {
  const result = await request('', 'POST', input)
  assert.equal(result.status, 201)
  const path = '/' + result.data._id
  let current = result.data
  async function patch(body, expected = 200) {
    const { status, data } = await request(path, 'PATCH', { ...body, version: current.version })
    assert.equal(status, expected, data.error)
    if (expected === 200) current = data
  }
  await patch({ kind: 'transition', to: 'Resolved', text: 'Fixed', rootCause: 'Proxy' }, 422)
  await patch({ kind: 'edit', fields: { ...input, owner: 'Sam' } })
  await patch({ kind: 'transition', to: 'Investigating', text: 'Checking logs.' })
  await patch({ kind: 'note', text: 'Found a bad route.' })
  await patch({ kind: 'transition', to: 'Monitoring', text: 'Rolling back.' })
  await patch({ kind: 'transition', to: 'Resolved', text: 'Rolled back.' }, 422)
  await patch({
    kind: 'transition',
    to: 'Resolved',
    text: 'Rolled back.',
    rootCause: 'Wrong proxy route.',
  })
  assert.ok(current.resolvedAt)
  await patch({ kind: 'note', text: 'After closure' }, 422)
  await patch({ kind: 'transition', to: 'Investigating', text: 'Errors returned.' })
  const { data } = await request(path)
  assert.equal(data.status, 'Investigating')
  assert.equal(data.owner, 'Sam')
  assert.equal(data.resolvedAt, null)
  assert.equal(data.history.length, 7)
  assert.equal(data.history.at(-2).rootCause, 'Wrong proxy route.')
  const saved = await connection.db.collection('incidents').findOne({ _id: data._id })
  assert.equal(saved.version, 7)
  assert.equal(saved.history.at(-1).text, 'Errors returned.')
})

test('two competing writes produce one success, one conflict and only one new event', async () => {
  const { data } = await request('', 'POST', input)
  const path = '/' + data._id
  const results = await Promise.all(
    ['First', 'Second'].map(text => request(path, 'PATCH', { kind: 'note', version: 1, text })),
  )
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409])
  const stored = (await request(path)).data
  assert.equal(stored.history.length, 2)
  assert.equal(stored.lastNote, results.find(result => result.status === 200).data.lastNote)
})
