import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { getDataGeneration, requireCurrentDataGeneration, restoreExclusively, socketRequireCurrentDataGeneration, trackRequests } from './maintenance.js'
import { DATA_GENERATION_STALE } from '../../../shared/constants/dataGeneration.js'

test('restore rejects active requests and disconnects sockets before switching data', () => {
  const restoreReq = {}
  const otherReq = {}
  const restoreRes = new EventEmitter()
  const otherRes = new EventEmitter()
  trackRequests(restoreReq, restoreRes, () => {})
  trackRequests(otherReq, otherRes, () => {})
  assert.throws(() => restoreExclusively(restoreReq, () => {}, () => {}), { status: 409 })
  otherRes.emit('finish')
  const order = []
  const previous = getDataGeneration()
  restoreExclusively(restoreReq, () => order.push('disconnect'), () => order.push('switch'))
  assert.deepEqual(order, ['disconnect', 'switch'])
  assert.notEqual(getDataGeneration(), previous)
  restoreRes.emit('finish')
})

test('only current-generation writes and sockets are accepted after a restore', () => {
  const old = getDataGeneration()
  assert.throws(() => restoreExclusively({}, () => {}, () => { throw new Error('failed') }), /failed/)
  assert.equal(getDataGeneration(), old)
  restoreExclusively({}, () => {}, () => {})
  const res = {
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body },
  }
  requireCurrentDataGeneration({ method: 'PUT', get: () => old }, res, () => assert.fail('stale write accepted'))
  assert.equal(res.statusCode, 409)
  assert.equal(res.body.code, DATA_GENERATION_STALE)
  let allowed = false
  requireCurrentDataGeneration({ method: 'PUT', get: () => getDataGeneration() }, res, () => { allowed = true })
  assert.equal(allowed, true)
  socketRequireCurrentDataGeneration({ handshake: { auth: { dataGeneration: old } } }, (error) => {
    assert.equal(error.data.code, DATA_GENERATION_STALE)
  })
  socketRequireCurrentDataGeneration({ handshake: { auth: { dataGeneration: getDataGeneration() } } }, (error) => {
    assert.equal(error, undefined)
  })
})
