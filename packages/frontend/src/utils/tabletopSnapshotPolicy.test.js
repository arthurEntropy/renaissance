import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tabletopSnapshotAction } from './tabletopSnapshotPolicy.js'

test('out-of-order snapshots cannot overwrite a newer canvas', () => {
  assert.equal(tabletopSnapshotAction(1, 2, false), 'ignore')
  assert.equal(tabletopSnapshotAction(undefined, 2, false), 'ignore')
  assert.equal(tabletopSnapshotAction(2, 2, false), 'apply')
  assert.equal(tabletopSnapshotAction(3, 2, false), 'apply')
})

test('a pending canvas draft is not overwritten by same or newer revisions', () => {
  assert.equal(tabletopSnapshotAction(2, 2, true), 'roll-log-only')
  assert.equal(tabletopSnapshotAction(3, 2, true), 'conflict')
})
