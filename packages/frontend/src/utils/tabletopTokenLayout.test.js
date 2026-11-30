import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getHalfTokenOffsets } from './tabletopTokenLayout.js'

test('half-size tokens cycle through quadrants independently per square', () => {
  const items = [
    { id: 'large', x: 0, y: 0, size: 2 },
    ...Array.from({ length: 6 }, (_, id) => ({ id, x: 0, y: 0, size: 0.5 })),
    { id: 'other', x: -40, y: 0, size: 0.5 },
  ]
  const offsets = getHalfTokenOffsets(items, 40)
  assert.deepEqual([...offsets.values()], [
    { x: 0, y: 0 }, { x: 20, y: 0 }, { x: 0, y: 20 },
    { x: 20, y: 20 }, { x: 0, y: 0 }, { x: 20, y: 0 },
    { x: 0, y: 0 },
  ])
  assert.equal(offsets.has('large'), false)
  assert.deepEqual(items[1], { id: 0, x: 0, y: 0, size: 0.5 })
})
