import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Server } from 'socket.io'
import { io as connectClient } from 'socket.io-client'
import { SESSION_EVENTS } from '../../../shared/constants/sessionEvents.js'
import { TABLETOP_EVENTS } from '../../../shared/constants/tabletopSocketEvents.js'

const root = await mkdtemp(join(tmpdir(), 'renaissance-security-'))
process.env.DATA_DIR = root
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
process.env.FIREBASE_SERVICE_ACCOUNT_KEY = JSON.stringify({
  project_id: 'security-test',
  client_email: 'test@security-test.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
})
process.env.FIREBASE_PROJECT_ID = 'security-test'

const { getAuth } = await import('../config/firebase.js')
const { setupEngagementHandlers } = await import('./sessionController.js')
const { setupTabletopSocketHandlers } = await import('./tabletopSocketController.js')
const { getDataGeneration } = await import('../utils/maintenance.js')
const { verifyToken, optionalVerifyToken, requireAdmin } = await import('../middleware/auth.js')
const { deleteUser, syncUserProfile, updateUser } = await import('./userController.js')
const { getPendingInvites, getUserCampaigns, respondToInvite, updateCampaignTabletop, clearTabletopRollLog } = await import('./campaignController.js')

const auth = getAuth()
auth.verifyIdToken = async (token, checkRevoked) => {
  assert.equal(checkRevoked, true)
  if (token === 'invalid') throw new Error('Invalid test token')
  return { uid: token, role: 'admin', email: `${token}@example.test` }
}
auth.updateUser = async () => {}
auth.setCustomUserClaims = async () => {}
auth.revokeRefreshTokens = async () => {}

const writeRecord = async (directory, name, data) => {
  await mkdir(join(root, directory), { recursive: true })
  await writeFile(join(root, directory, `${name}.json`), JSON.stringify(data))
}
const user = (id, role = 'user', status = 'approved') => ({ id, name: id, role, status, isDeleted: false })
const member = (userId, status = 'accepted', role = 'player') => ({ userId, status, role })
const campaignA = { id: 'a', name: 'A', members: [member('alice'), member('bob'), member('spectator'), member('invited', 'pending')], tabletopIds: ['table-a'], secret: 'private' }
const campaignB = { id: 'b', name: 'B', members: [member('outsider')] }

for (const id of ['alice', 'bob', 'spectator', 'outsider', 'invited', 'admin', 'deleted-admin', 'pending']) {
  await writeRecord('users', id, user(id, id.includes('admin') ? 'admin' : 'user', id === 'pending' ? 'pending' : 'approved'))
}
await writeRecord('campaigns', 'a', campaignA)
await writeRecord('campaigns', 'b', campaignB)
await writeRecord('tabletops', 'table_a', { id: 'table-a', name: 'table-a', campaignId: 'a', rollLog: [] })
await writeRecord('playerCharacters', 'alice-character', { id: 'alice-character', name: 'Alice', ownerId: 'alice' })
await writeRecord('playerCharacters', 'bob-character', { id: 'bob-character', name: 'Bob', ownerId: 'bob' })
await writeRecord('playerCharacters', 'outsider-character', { id: 'outsider-character', name: 'Outsider', ownerId: 'outsider' })

const httpServer = createServer()
const io = new Server(httpServer)
setupEngagementHandlers(io)
setupTabletopSocketHandlers(io)
await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve))
const url = `http://127.0.0.1:${httpServer.address().port}`
const clients = []
after(async () => {
  for (const client of clients) client.disconnect()
  await new Promise((resolve) => io.close(resolve))
  await rm(root, { recursive: true, force: true })
})

const nextEvent = (socket, event) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => {
    socket.off(event, handler)
    reject(new Error(`Timed out waiting for ${event}`))
  }, 3000)
  const handler = (data) => {
    clearTimeout(timer)
    resolve(data)
  }
  socket.once(event, handler)
})

const connect = async (namespace, token, expected = 'connect') => {
  const socket = connectClient(`${url}/${namespace}`, {
    autoConnect: false,
    reconnection: false,
    auth: { ...(token ? { token } : {}), dataGeneration: getDataGeneration() },
  })
  clients.push(socket)
  const result = nextEvent(socket, expected)
  socket.connect()
  await result
  return socket
}

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this },
  json(body) { this.body = body; return this },
})

test('engagement requires approved accounts and enforces participants and campaign spectators', async () => {
  await connect('engagement', null, 'connect_error')
  await connect('engagement', 'pending', 'connect_error')
  const alice = await connect('engagement', 'alice')
  const bob = await connect('engagement', 'bob')
  const outsider = await connect('engagement', 'outsider')
  const spectator = await connect('engagement', 'spectator')

  let reply = nextEvent(alice, SESSION_EVENTS.ERROR)
  alice.emit(SESSION_EVENTS.CANCEL_SESSION)
  assert.match((await reply).error, /Invalid/)
  reply = nextEvent(alice, SESSION_EVENTS.ERROR)
  alice.emit(SESSION_EVENTS.AUTO_JOIN_OR_CREATE, { campaignId: 'a', characterInfo: { id: 'bob-character' }, selectedDice: [], engagementSuccesses: [] })
  assert.match((await reply).error, /unauthorized/)

  reply = nextEvent(outsider, SESSION_EVENTS.ERROR)
  outsider.emit(SESSION_EVENTS.AUTO_JOIN_OR_CREATE, { campaignId: 'a', characterInfo: { id: 'alice-character' }, selectedDice: [], engagementSuccesses: [] })
  assert.match((await reply).error, /denied/)

  reply = nextEvent(alice, SESSION_EVENTS.SESSION_CREATED)
  alice.emit(SESSION_EVENTS.AUTO_JOIN_OR_CREATE, { campaignId: 'a', characterInfo: { id: 'alice-character', name: 'spoofed' }, selectedDice: [{ dieSize: 6 }], engagementSuccesses: [] })
  const created = await reply
  const sessionId = created.sessionId
  assert.equal(created.session.users[0].characterInfo.name, 'Alice')

  reply = nextEvent(outsider, SESSION_EVENTS.ERROR)
  outsider.emit(SESSION_EVENTS.SPECTATE_SESSION, { sessionId })
  assert.match((await reply).error, /denied/)
  reply = nextEvent(spectator, SESSION_EVENTS.SESSION_UPDATED)
  spectator.emit(SESSION_EVENTS.SPECTATE_SESSION, { sessionId })
  assert.equal((await reply).session.id, sessionId)

  reply = nextEvent(spectator, SESSION_EVENTS.ERROR)
  spectator.emit(SESSION_EVENTS.CANCEL_SESSION, { sessionId })
  assert.match((await reply).error, /denied/)

  reply = nextEvent(alice, SESSION_EVENTS.SESSION_UPDATED)
  bob.emit(SESSION_EVENTS.AUTO_JOIN_OR_CREATE, { campaignId: 'a', characterInfo: { id: 'bob-character' }, selectedDice: [{ dieSize: 6 }], engagementSuccesses: [] })
  assert.equal((await reply).session.users.length, 2)

  reply = nextEvent(bob, SESSION_EVENTS.ERROR)
  bob.emit(SESSION_EVENTS.SUBMIT_ROLL_RESULTS, { sessionId, characterId: 'alice-character', rollResults: { diceResults: [] } })
  assert.match((await reply).error, /denied/)
  for (const value of [0, 7, 1.5]) {
    reply = nextEvent(alice, SESSION_EVENTS.ERROR)
    alice.emit(SESSION_EVENTS.SUBMIT_ROLL_RESULTS, { sessionId, characterId: 'alice-character', rollResults: { diceResults: [{ dieRollValue: value, die: { dieSize: 6 } }] } })
    assert.match((await reply).error, /Invalid/)
  }
  reply = nextEvent(alice, SESSION_EVENTS.ERROR)
  alice.emit(SESSION_EVENTS.SUBMIT_ROLL_RESULTS, { sessionId, characterId: 'alice-character', rollResults: { diceResults: [{ dieRollValue: 3, die: { dieSize: 8 } }] } })
  assert.match((await reply).error, /Invalid/)
  reply = nextEvent(bob, SESSION_EVENTS.SESSION_UPDATED)
  alice.emit(SESSION_EVENTS.SUBMIT_ROLL_RESULTS, { sessionId, characterId: 'alice-character', rollResults: { diceResults: [{ dieRollValue: 3, die: { dieSize: 6 } }] } })
  assert.equal((await reply).session.users[0].rollTotal, 3)
  reply = nextEvent(alice, SESSION_EVENTS.ERROR)
  alice.emit(SESSION_EVENTS.ACCEPTANCE_STATE_UPDATED, { sessionId, accepted: true })
  assert.match((await reply).error, /denied/)

  reply = nextEvent(alice, SESSION_EVENTS.SESSION_UPDATED)
  bob.emit(SESSION_EVENTS.SUBMIT_ROLL_RESULTS, { sessionId, characterId: 'bob-character', rollResults: { diceResults: [{ dieRollValue: 5, die: { dieSize: 6 } }] } })
  await reply
  reply = nextEvent(alice, SESSION_EVENTS.SESSION_COMPLETED)
  alice.emit(SESSION_EVENTS.COMPLETE_SESSION, { sessionId, winner: 0 })
  assert.equal((await reply).session.winner, 1)

  await writeRecord('campaigns', 'a', { ...campaignA, members: campaignA.members.filter((m) => m.userId !== 'spectator') })
  reply = nextEvent(spectator, SESSION_EVENTS.ERROR)
  alice.emit(SESSION_EVENTS.RESULT_INDICATOR_UPDATED, { sessionId, index: 0, state: 'win' })
  assert.match((await reply).error, /denied/)
  reply = nextEvent(alice, SESSION_EVENTS.SESSION_CANCELLED)
  alice.emit(SESSION_EVENTS.CANCEL_SESSION, { sessionId })
  await reply
})

test('optional authentication treats unapproved profiles as visitors', async () => {
  const req = { headers: { authorization: 'Bearer pending' } }
  const res = response()
  let called = false
  await optionalVerifyToken(req, res, () => { called = true })
  assert.equal(called, true)
  assert.equal(req.user, undefined)
})

test('revoked socket accounts cannot send or receive tabletop updates', async () => {
  await writeRecord('campaigns', 'a', campaignA)
  const alice = await connect('tabletop', 'alice')
  const bob = await connect('tabletop', 'bob')
  for (const client of [alice, bob]) {
    const reply = nextEvent(client, TABLETOP_EVENTS.JOIN_ACK)
    client.emit(TABLETOP_EVENTS.JOIN, { tabletopId: 'table-a', campaignId: 'a' })
    await reply
  }
  try {
    await writeRecord('users', 'bob', user('bob', 'user', 'pending'))
    let reply = nextEvent(bob, TABLETOP_EVENTS.ERROR)
    bob.emit(TABLETOP_EVENTS.ROLL_LOGGED, { tabletopId: 'table-a', entry: { value: 'forged' } })
    assert.match((await reply).message, /denied/)
    reply = nextEvent(bob, TABLETOP_EVENTS.ERROR)
    alice.emit(TABLETOP_EVENTS.STATE_PUSH, { tabletopId: 'table-a', snapshot: { items: [] } })
    assert.match((await reply).message, /denied/)
  } finally {
    await writeRecord('users', 'bob', user('bob'))
    alice.disconnect()
    bob.disconnect()
  }
})

test('tabletop events require membership in the tabletop campaign and recheck recipients', async () => {
  await writeRecord('campaigns', 'a', campaignA)
  const alice = await connect('tabletop', 'alice')
  const bob = await connect('tabletop', 'bob')
  const outsider = await connect('tabletop', 'outsider')

  let reply = nextEvent(outsider, TABLETOP_EVENTS.ERROR)
  outsider.emit(TABLETOP_EVENTS.JOIN, { campaignId: 'b', tabletopId: 'table-a' })
  assert.match((await reply).message, /denied/)
  reply = nextEvent(outsider, TABLETOP_EVENTS.ERROR)
  outsider.emit(TABLETOP_EVENTS.ROLL_LOGGED, { tabletopId: 'table-a', entry: { value: 'forged' } })
  assert.match((await reply).message, /denied/)
  assert.deepEqual(JSON.parse(await readFile(join(root, 'tabletops/table_a.json'), 'utf8')).rollLog, [])

  for (const client of [alice, bob]) {
    reply = nextEvent(client, TABLETOP_EVENTS.JOIN_ACK)
    client.emit(TABLETOP_EVENTS.JOIN, { tabletopId: 'table-a', campaignId: 'a' })
    await reply
  }
  reply = nextEvent(bob, TABLETOP_EVENTS.ROLL_RECEIVED)
  alice.emit(TABLETOP_EVENTS.ROLL_LOGGED, { tabletopId: 'table-a', rollLogVersion: 0, entry: { id: 'legitimate', value: 'legitimate' } })
  assert.equal((await reply).entry.value, 'legitimate')
  assert.equal(JSON.parse(await readFile(join(root, 'tabletops/table_a.json'), 'utf8')).rollLog[0].value, 'legitimate')

  await writeRecord('campaigns', 'a', { ...campaignA, members: campaignA.members.filter((m) => m.userId !== 'bob') })
  reply = nextEvent(bob, TABLETOP_EVENTS.ERROR)
  alice.emit(TABLETOP_EVENTS.STATE_PUSH, { tabletopId: 'table-a', snapshot: { items: [] } })
  assert.match((await reply).message, /denied/)
  reply = nextEvent(bob, TABLETOP_EVENTS.ERROR)
  bob.emit(TABLETOP_EVENTS.ROLL_LOGGED, { tabletopId: 'table-a', campaignId: 'a', entry: { value: 'forged' } })
  assert.match((await reply).message, /denied/)
})

test('tabletop revisions reject stale writers and preserve independently appended rolls', async () => {
  await writeRecord('campaigns', 'a', campaignA)
  await writeRecord('tabletops', 'revision', { id: 'revision', name: 'revision', campaignId: 'a', items: [], rollLog: [] })
  const alice = await connect('tabletop', 'alice')
  const bob = await connect('tabletop', 'bob')
  for (const client of [alice, bob]) {
    const joined = nextEvent(client, TABLETOP_EVENTS.JOIN_ACK)
    client.emit(TABLETOP_EVENTS.JOIN, { tabletopId: 'revision', campaignId: 'a' })
    assert.equal((await joined).snapshot.revision, 0)
  }
  const request = (body) => ({ params: { id: 'a', tabletopId: 'revision' }, body })
  let res = response()
  updateCampaignTabletop(request({ revision: 0, items: [{ id: 'token', x: 1, y: 2 }] }), res)
  assert.equal(res.body.revision, 1)

  const received = nextEvent(bob, TABLETOP_EVENTS.ROLL_RECEIVED)
  assert.deepEqual(await alice.timeout(3000).emitWithAck(TABLETOP_EVENTS.ROLL_LOGGED, {
    tabletopId: 'revision', campaignId: 'a', rollLogVersion: 0, entry: { id: 'roll', value: 5 },
  }), { ok: true })
  await received
  res = response()
  updateCampaignTabletop(request({ revision: 0, items: [] }), res)
  assert.equal(res.statusCode, 409)
  res = response()
  updateCampaignTabletop(request({ revision: 1, items: [{ id: 'token', x: 3, y: 4 }] }), res)
  assert.equal(res.body.revision, 2)
  assert.equal(res.body.rollLog[0].id, 'roll')
  for (const invalid of [
    { items: [null] },
    { items: [{ id: 'bad', x: '1', y: 2 }] },
    { transform: { x: 0, y: 0, scale: 0 } },
    { combatGroups: [{ id: 'group', name: 'Group', combatants: [null] }] },
    { radiusAreas: [{ id: 'area', originX: 0, originY: 0, radiusFeet: -1 }] },
  ]) {
    res = response()
    updateCampaignTabletop(request({ revision: 2, ...invalid }), res)
    assert.equal(res.statusCode, 400)
  }
  res = response()
  updateCampaignTabletop(request({ revision: 2, rollLog: [] }), res)
  assert.equal(res.statusCode, 400)

  const update = nextEvent(bob, TABLETOP_EVENTS.STATE_UPDATED)
  alice.emit(TABLETOP_EVENTS.STATE_PUSH, { tabletopId: 'revision', snapshot: { revision: 1, items: [] } })
  const snapshot = (await update).snapshot
  assert.equal(snapshot.revision, 2)
  assert.equal(snapshot.items[0].x, 3)

  const joined = nextEvent(bob, TABLETOP_EVENTS.JOIN_ACK)
  bob.emit(TABLETOP_EVENTS.JOIN, { tabletopId: 'revision', campaignId: 'a' })
  assert.equal((await joined).snapshot.rollLog[0].id, 'roll')
  res = response()
  clearTabletopRollLog(request({ rollLogVersion: 0 }), res)
  assert.deepEqual(res.body.rollLog, [])
  assert.equal(res.body.rollLogVersion, 1)
  const stale = await alice.timeout(3000).emitWithAck(TABLETOP_EVENTS.ROLL_LOGGED, {
    tabletopId: 'revision', campaignId: 'a', rollLogVersion: 0, entry: { id: 'late-roll' },
  })
  assert.equal(stale.code, 'ROLL_LOG_CONFLICT')
  assert.deepEqual(JSON.parse(await readFile(join(root, 'tabletops/revision.json'), 'utf8')).rollLog, [])
  assert.deepEqual(await alice.timeout(3000).emitWithAck(TABLETOP_EVENTS.ROLL_LOGGED, {
    tabletopId: 'revision', campaignId: 'a', rollLogVersion: 1, entry: { id: 'new-roll' },
  }), { ok: true })
  res = response()
  clearTabletopRollLog(request({ rollLogVersion: 0 }), res)
  assert.equal(res.statusCode, 409)
  assert.equal(res.body.code, 'ROLL_LOG_CONFLICT')
  assert.equal(JSON.parse(await readFile(join(root, 'tabletops/revision.json'), 'utf8')).rollLog[0].id, 'new-roll')
  alice.disconnect()
  bob.disconnect()
})

test('tabletop character notifications use persisted campaign-visible data', async () => {
  await writeRecord('campaigns', 'a', {
    ...campaignA,
    members: campaignA.members.map((entry) => entry.userId === 'alice'
      ? { ...entry, characterIds: ['alice-character'] } : entry),
  })
  const alice = await connect('tabletop', 'alice')
  const bob = await connect('tabletop', 'bob')
  for (const client of [alice, bob]) {
    const joined = nextEvent(client, TABLETOP_EVENTS.JOIN_ACK)
    client.emit(TABLETOP_EVENTS.JOIN, { tabletopId: 'table-a', campaignId: 'a' })
    await joined
  }
  const received = nextEvent(bob, TABLETOP_EVENTS.CHARACTER_SYNCED)
  alice.emit(TABLETOP_EVENTS.CHARACTER_UPDATED, {
    tabletopId: 'table-a', character: { id: 'alice-character', name: 'unsaved forged name' },
  })
  assert.equal((await received).character.name, 'Alice')
  alice.disconnect()
  bob.disconnect()
  await writeRecord('campaigns', 'a', campaignA)
})

test('matchmaking isolates campaigns and sessions without a campaign cannot be spectated', async () => {
  const alice = await connect('engagement', 'alice')
  const outsider = await connect('engagement', 'outsider')
  const spectator = await connect('engagement', 'spectator')
  let reply = nextEvent(alice, SESSION_EVENTS.SESSION_CREATED)
  alice.emit(SESSION_EVENTS.AUTO_JOIN_OR_CREATE, { campaignId: 'a', characterInfo: { id: 'alice-character' }, selectedDice: [], engagementSuccesses: [] })
  const first = await reply
  reply = nextEvent(outsider, SESSION_EVENTS.SESSION_CREATED)
  outsider.emit(SESSION_EVENTS.AUTO_JOIN_OR_CREATE, { campaignId: 'b', characterInfo: { id: 'outsider-character' }, selectedDice: [], engagementSuccesses: [] })
  assert.notEqual((await reply).sessionId, first.sessionId)

  alice.emit(SESSION_EVENTS.CANCEL_SESSION, { sessionId: first.sessionId })
  reply = nextEvent(alice, SESSION_EVENTS.SESSION_CREATED)
  alice.emit(SESSION_EVENTS.AUTO_JOIN_OR_CREATE, { characterInfo: { id: 'alice-character' }, selectedDice: [], engagementSuccesses: [] })
  const global = await reply
  reply = nextEvent(spectator, SESSION_EVENTS.ERROR)
  spectator.emit(SESSION_EVENTS.SPECTATE_SESSION, { sessionId: global.sessionId })
  assert.match((await reply).error, /denied/)
  alice.disconnect()
  outsider.disconnect()
  spectator.disconnect()
})

test('deleted and demoted admins cannot use stale claims or recreate a profile', async () => {
  const req = { headers: { authorization: 'Bearer deleted-admin' } }
  let res = response()
  let continued = false
  await verifyToken(req, res, () => { continued = true })
  assert.equal(continued, true)
  await requireAdmin(req, res, () => { continued = true })
  assert.equal(res.statusCode, 200)

  const calls = []
  auth.updateUser = async (...args) => { calls.push(['disable', ...args]) }
  auth.setCustomUserClaims = async (...args) => { calls.push(['claims', ...args]) }
  auth.revokeRefreshTokens = async (...args) => { calls.push(['revoke', ...args]) }
  res = response()
  await deleteUser({ params: { userId: 'deleted-admin' } }, res)
  assert.equal(res.statusCode, 200)
  assert.deepEqual(calls.map((call) => call[0]), ['disable', 'claims', 'revoke'])
  assert.deepEqual(calls[0][2], { disabled: true })

  res = response()
  await verifyToken(req, res, () => {})
  assert.equal(req.user.role, 'user')
  await requireAdmin(req, res, () => assert.fail('Deleted admin was authorized'))
  assert.equal(res.statusCode, 403)
  res = response()
  await syncUserProfile({ user: { uid: 'deleted-admin', email: 'deleted-admin@example.test' }, body: {} }, res)
  assert.equal(res.statusCode, 403)

  res = response()
  await updateUser({ params: { userId: 'admin' }, body: { role: 'user' } }, res)
  assert.equal(res.statusCode, 200)
  assert.deepEqual(calls.at(-1), ['revoke', 'admin'])
  const demotedReq = { headers: { authorization: 'Bearer admin' } }
  res = response()
  await verifyToken(demotedReq, res, () => {})
  assert.equal(demotedReq.user.role, 'user')
  await requireAdmin(demotedReq, res, () => assert.fail('Demoted admin was authorized'))
  assert.equal(res.statusCode, 403)
})

test('a failed Firebase deletion still denies admin access and can be retried', async () => {
  await writeRecord('users', 'retry_admin', user('retry_admin', 'admin'))
  auth.updateUser = async () => { throw new Error('test Firebase outage') }
  let res = response()
  await deleteUser({ params: { userId: 'retry_admin' } }, res)
  assert.equal(res.statusCode, 500)
  const req = { headers: { authorization: 'Bearer retry_admin' } }
  res = response()
  await verifyToken(req, res, () => {})
  await requireAdmin(req, res, () => assert.fail('Deleted admin was authorized'))
  assert.equal(res.statusCode, 403)
  auth.updateUser = async () => {}
  res = response()
  await deleteUser({ params: { userId: 'retry_admin' } }, res)
  assert.equal(res.statusCode, 200)
})

test('pending and declined invitations do not disclose the campaign record', () => {
  const req = { user: { uid: 'invited' } }
  let res = response()
  getPendingInvites(req, res)
  assert.equal(res.body[0].name, 'A')
  assert.equal(res.body[0].secret, undefined)
  assert.equal(res.body[0].tabletopIds, undefined)
  res = response()
  getUserCampaigns(req, res)
  assert.equal(res.body[0].secret, undefined)
  res = response()
  respondToInvite({ ...req, params: { id: 'a', userId: 'invited' }, body: { accept: false } }, res)
  assert.equal(res.body.secret, undefined)
})
