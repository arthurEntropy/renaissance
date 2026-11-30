import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clampReflectionExtent, reflectionMask } from './tabletopReflection.js'

test('reflection extent clamps old and new values to the supported range', () => {
  assert.equal(clampReflectionExtent(0), 5)
  assert.equal(clampReflectionExtent(100), 50)
  assert.equal(clampReflectionExtent(30), 30)
  assert.equal(clampReflectionExtent(undefined), 25)
})

test('reflection masks fade away from each map edge', () => {
  assert.equal(reflectionMask(-1, 25, 'x'), 'linear-gradient(to right, transparent 75%, black 100%)')
  assert.equal(reflectionMask(1, 25, 'x'), 'linear-gradient(to right, black 0%, transparent 25%)')
  assert.equal(reflectionMask(-1, 5, 'y'), 'linear-gradient(to bottom, transparent 95%, black 100%)')
  assert.equal(reflectionMask(1, 50, 'y'), 'linear-gradient(to bottom, black 0%, transparent 50%)')
  assert.equal(reflectionMask(0, 25, 'x'), 'none')
})
