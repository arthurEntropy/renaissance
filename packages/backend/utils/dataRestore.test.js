import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDataRestore } from './dataRestore.js'

const root = mkdtempSync(join(tmpdir(), 'renaissance-restore-'))
after(() => rmSync(root, { recursive: true, force: true }))

function setup(name, fail) {
  const dir = join(root, name)
  mkdirSync(join(dir, '.restore', 'incoming'), { recursive: true })
  writeFileSync(join(dir, 'data.json'), '{"version":1}')
  writeFileSync(join(dir, '.restore', 'incoming', 'data.json'), '{"version":2}')
  let calls = 0
  const restore = createDataRestore(dir, {
    rename(from, to) {
      if (fail(++calls)) throw new Error('injected rename failure')
      renameSync(from, to)
    },
  })
  return { dir, restore }
}

test('failed restore puts the complete original dataset back', () => {
  const { dir, restore } = setup('rollback', (call) => call === 2)
  assert.throws(() => restore.commit(), /injected/)
  restore.assertAvailable()
  assert.equal(readFileSync(join(dir, 'data.json'), 'utf8'), '{"version":1}')
})

test('interrupted rollback is recovered before the store becomes available', () => {
  const { dir, restore } = setup('restart', (call) => call === 2 || call === 3)
  assert.throws(() => restore.commit(), /requires intervention/)
  assert.throws(() => restore.assertAvailable(), /requires recovery/)
  const restarted = createDataRestore(dir)
  restarted.recover()
  restarted.assertAvailable()
  assert.equal(readFileSync(join(dir, 'data.json'), 'utf8'), '{"version":1}')
})
