import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assertDataCurrent, getDataGeneration, reloadRequired, requireDataReload } from './dataGeneration.js'

test('shares the initial generation and blocks writes after a restore notice', async () => {
  const originalFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => {
    calls++
    return { ok: true, json: async () => ({ generation: 'first-generation' }) }
  }
  try {
    assert.deepEqual(await Promise.all([getDataGeneration(), getDataGeneration()]), ['first-generation', 'first-generation'])
    assert.equal(calls, 1)
    requireDataReload()
    assert.equal(reloadRequired.value, true)
    assert.throws(assertDataCurrent, /Reload/)
  } finally {
    globalThis.fetch = originalFetch
  }
})
