import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { localMongo } from '../server/local.js'
import { connect } from '../server/store.js'
import { createApp } from '../server/app.js'
import { seedIfEmpty } from '../server/sample.js'
import { addAccount, demoAccounts, seedDemoAccounts } from '../server/accounts.js'

let mongo, connection, server, url, sessionUrl, engineer
let now = Date.now()
const password = 'Only for local tests'
const login = (email, extra = {}) => ({ email, password, ...extra })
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
  for (const role of ['Admin', 'Engineer', 'Viewer']) {
    await addAccount(connection.db.collection('users'), {
      email: role.toLowerCase() + '@team.test',
      role,
      name: role + ' User',
      password,
    })
  }
  server = createApp(connection.db, { now: () => now }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = 'http://127.0.0.1:' + server.address().port + '/api/incidents'
  sessionUrl = new URL('/api/session', url)
  engineer = await signIn('engineer@team.test')
})

after(async () => {
  server?.close()
  await connection?.close()
  await mongo?.stop()
})

async function session(method, data, cookie = '') {
  const response = await fetch(sessionUrl, {
    method,
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(data),
  })
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get('set-cookie'),
  }
}

async function signIn(email, old = '') {
  const result = await session('POST', login(email), old)
  assert.equal(result.status, 200)
  assert.match(result.cookie, /HttpOnly/)
  assert.match(result.cookie, /SameSite=Strict/)
  assert.match(result.cookie, /Path=\/api/)
  return result.cookie.split(';')[0]
}

async function request(path = '', method = 'GET', body, cookie = engineer) {
  const result = await fetch(url + path, {
    method,
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  })
  return { status: result.status, data: await result.json() }
}

const defaults = { P1: 1, P2: 4, P3: 12, P4: 24 }
const custom = { P1: 2, P2: 6, P3: 18, P4: 48 }

async function sla(cookie, body) {
  const result = await fetch(new URL('/api/settings/sla', url), {
    method: body ? 'PUT' : 'GET',
    headers: { 'content-type': 'application/json', cookie },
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
    headers: { 'content-type': 'application/json', cookie: engineer },
    body: '{',
  })
  assert.equal(response.status, 400)
  assert.equal(
    (await fetch(url, { method: 'POST', body: 'text', headers: { cookie: engineer } })).status,
    415,
  )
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
  assert.ok(saved.history.every(event => event.actor === 'Engineer User'))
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

test('anonymous requests cannot read or modify incidents', async () => {
  for (const [path, method] of [
    ['', 'GET'],
    ['/1015', 'GET'],
    ['', 'POST'],
    ['/1015', 'PATCH'],
  ]) {
    const body = method === 'GET' ? undefined : input
    assert.equal((await request(path, method, body, '')).status, 401)
  }
  assert.equal((await request('', 'GET', undefined, 'incidentflow_session=unknown')).status, 401)
})

test('configured accounts use salted hashes and exclude demo credentials', async () => {
  const users = connection.db.collection('users')
  const first = await users.findOne({ _id: 'admin@team.test' })
  const second = await users.findOne({ _id: 'viewer@team.test' })
  assert.equal(first.password, undefined)
  assert.notEqual(first.hash, password)
  assert.notEqual(first.salt, second.salt)
  assert.notEqual(first.hash, second.hash)
  await seedDemoAccounts(connection.db)
  await seedDemoAccounts(connection.db)
  assert.equal(await connection.db.collection('demoUsers').countDocuments(), 3)
  assert.deepEqual((await session('GET')).data, { user: null, demoAccounts: [] })
  const { email, password: demoPassword } = demoAccounts[0]
  assert.equal((await session('POST', { email, password: demoPassword })).status, 401)
})

test('login rejects invalid credentials, supplied roles and cross-origin requests', async () => {
  const wrong = await session('POST', login('admin@team.test', { password: 'wrong' }))
  const missing = await session('POST', login('missing@team.test'))
  assert.equal(wrong.status, 401)
  assert.deepEqual(wrong, missing)
  assert.equal(wrong.cookie, null)
  assert.equal((await session('POST', login('viewer@team.test', { role: 'Admin' }))).status, 422)
  const response = await fetch(sessionUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:1' },
    body: JSON.stringify(login('admin@team.test')),
  })
  assert.equal(response.status, 403)
})

test('sessions restore a safe profile, rotate on login and stop working on logout', async () => {
  const old = await signIn(' ADMIN@TEAM.TEST ')
  const profile = await session('GET', undefined, old)
  assert.deepEqual(profile.data.user, {
    email: 'admin@team.test',
    name: 'Admin User',
    role: 'Admin',
  })
  const current = await signIn('admin@team.test', old)
  assert.notEqual(old, current)
  assert.equal((await request('', 'GET', undefined, old)).status, 401)
  const logout = await session('DELETE', undefined, current)
  assert.equal(logout.status, 200)
  assert.match(logout.cookie, /incidentflow_session=;/)
  assert.equal((await request('', 'GET', undefined, current)).status, 401)
})

test('viewers can read timelines but cannot create or change incidents', async () => {
  await seedIfEmpty(connection.db)
  const cookie = await signIn('viewer@team.test')
  const { data, status } = await request('', 'GET', undefined, cookie)
  assert.equal(status, 200)
  const path = '/' + data[0]._id
  const before = await request(path, 'GET', undefined, cookie)
  assert.equal(before.status, 200)
  assert.ok(before.data.history.length)
  assert.equal((await request('', 'POST', input, cookie)).status, 403)
  const note = { kind: 'note', version: before.data.version, text: 'Viewer update' }
  assert.equal((await request(path, 'PATCH', note, cookie)).status, 403)
  assert.deepEqual(await request(path, 'GET', undefined, cookie), before)
})

test('admins can write and each request uses the current database role', async () => {
  const cookie = await signIn('admin@team.test')
  const result = await request('', 'POST', input, cookie)
  assert.equal(result.status, 201)
  assert.equal(result.data.history[0].actor, 'Admin User')
  const path = '/' + result.data._id
  const note = { kind: 'note', version: 1, text: 'Checking' }
  assert.equal((await request(path, 'PATCH', { ...note, actor: 'Other' }, cookie)).status, 422)
  assert.equal((await request(path, 'PATCH', note, cookie)).status, 200)
  const users = connection.db.collection('users')
  const filter = { _id: 'admin@team.test' }
  await users.updateOne(filter, { $set: { role: 'Viewer' } })
  assert.equal((await request('', 'POST', input, cookie)).status, 403)
  assert.equal((await sla(cookie, { version: 0, hours: custom })).status, 403)
  await users.updateOne(filter, { $set: { role: 'Admin' } })
})

test('SLA defaults require sign-in and only admins can replace them', async () => {
  const update = { version: 0, hours: custom }
  assert.equal((await sla('')).status, 401)
  assert.equal((await sla('', update)).status, 401)
  const viewer = await signIn('viewer@team.test')
  for (const cookie of [viewer, engineer]) {
    assert.deepEqual(await sla(cookie), { status: 200, data: { version: 0, hours: defaults } })
    assert.equal((await sla(cookie, update)).status, 403)
  }
  assert.equal(await connection.db.collection('settings').countDocuments(), 0)
})

test('SLA validation rejects incomplete, inverted, out-of-range or forged settings', async () => {
  const admin = await signIn('admin@team.test')
  const valid = { hours: custom, version: 0 }
  const endpoint = new URL('/api/settings/sla', url)
  const badType = await fetch(endpoint, { method: 'PUT', headers: { cookie: admin }, body: 'text' })
  assert.equal(badType.status, 415)
  for (const body of [
    { hours: custom },
    { ...valid, version: -1 },
    { ...valid, version: 0.5 },
    { ...valid, updatedBy: 'Other' },
    { ...valid, hours: { P1: 2, P2: 6, P3: 12 } },
    { ...valid, hours: { ...custom, P5: 24 } },
    { ...valid, hours: { ...custom, P1: '2' } },
    { ...valid, hours: { ...custom, P1: 0 } },
    { ...valid, hours: { ...custom, P2: 1 } },
    { ...valid, hours: { ...custom, P3: 12.5 } },
    { ...valid, hours: { ...custom, P4: 169 } },
  ]) {
    assert.equal((await sla(admin, body)).status, 422, JSON.stringify(body))
  }
  assert.equal(await connection.db.collection('settings').countDocuments(), 0)
})

test('saved SLA targets are shared and reset without rewriting incidents', async t => {
  const settings = connection.db.collection('settings')
  t.after(() => settings.deleteOne({ _id: 'sla' }))
  const admin = await signIn('admin@team.test')
  const viewer = await signIn('viewer@team.test')
  const created = await request('', 'POST', input)
  const path = '/' + created.data._id
  const before = await request(path)
  assert.equal(before.status, 200)
  const hours = { ...custom, P1: 1, P3: 6, P4: 168 }
  const saved = await sla(admin, { hours, version: 0 })
  assert.equal(saved.status, 200)
  assert.equal(saved.data.version, 1)
  assert.equal(saved.data.updatedBy, 'Admin User')
  assert.ok(Number.isFinite(Date.parse(saved.data.updatedAt)))
  assert.deepEqual(saved.data.hours, hours)
  assert.deepEqual((await settings.findOne({ _id: 'sla' })).hours, hours)
  assert.deepEqual(await sla(viewer), saved)
  assert.deepEqual(await sla(engineer), saved)
  const reset = await sla(admin, { version: 1, hours: defaults })
  assert.equal(reset.status, 200)
  assert.equal(reset.data.version, 2)
  assert.deepEqual((await sla(engineer)).data.hours, defaults)
  assert.deepEqual(await request(path), before)
})

test('only one competing SLA save wins for both default and existing versions', async t => {
  const settings = connection.db.collection('settings')
  t.after(() => settings.deleteOne({ _id: 'sla' }))
  const admin = await signIn('admin@team.test')
  assert.equal((await sla(admin, { version: 1, hours: custom })).status, 409)
  for (const version of [0, 1]) {
    const choices = version === 0 ? [5, 6] : [7, 8]
    const results = await Promise.all(
      choices.map(P2 => sla(admin, { version, hours: { ...custom, P2 } })),
    )
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409])
    const winner = results.find(result => result.status === 200)
    assert.equal(winner.data.version, version + 1)
    assert.deepEqual(await sla(engineer), winner)
    assert.equal(await settings.countDocuments(), 1)
  }
})

test('a temporary login limit clears after a minute and sessions expire after eight hours', async () => {
  for (let i = 0; i < 5; i++) {
    assert.equal((await session('POST', login('locked@team.test'))).status, 401)
  }
  assert.equal((await session('POST', login('locked@team.test'))).status, 429)
  now += 60000
  assert.equal((await session('POST', login('locked@team.test'))).status, 401)
  const cookie = await signIn('viewer@team.test')
  now += 8 * 60 * 60 * 1000 - 1
  assert.equal((await request('', 'GET', undefined, cookie)).status, 200)
  now++
  assert.equal((await request('', 'GET', undefined, cookie)).status, 401)
})
