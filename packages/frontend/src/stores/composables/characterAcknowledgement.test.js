import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeCharacterAcknowledgement } from './characterAcknowledgement.js'

test('acknowledging a character save preserves later edits while advancing its revision', () => {
  const submitted = { id: 'one', revision: 1, stats: { hp: 4 }, updatedAt: 'old' }
  const current = { ...submitted, stats: { hp: 3 } }
  const saved = { ...submitted, revision: 2, updatedAt: 'new' }
  mergeCharacterAcknowledgement(current, submitted, saved)
  assert.deepEqual(current, { id: 'one', revision: 2, stats: { hp: 3 }, updatedAt: 'new' })
})
