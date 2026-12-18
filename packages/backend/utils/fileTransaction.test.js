import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFileTransaction, writeAtomic } from './fileTransaction.js'

const root = mkdtempSync(join(tmpdir(), 'renaissance-transaction-'))
after(() => rmSync(root, { recursive: true, force: true }))

const setup = (name) => {
  const dir = join(root, name)
  mkdirSync(dir)
  const a = join(dir, 'a.json')
  const b = join(dir, 'b.json')
  writeFileSync(a, '{"quantity":3}')
  writeFileSync(b, '{"quantity":1}')
  return { dir, a, b }
}

test('a failed second write restores both records', () => {
  const { dir, a, b } = setup('rollback')
  let calls = 0
  const transaction = createFileTransaction(dir, {
    writeAtomic(path, data) {
      if (++calls === 3) throw new Error('injected write failure')
      writeAtomic(path, data)
    },
  })
  assert.throws(() => transaction.commit([
    { path: a, data: { quantity: 2 } }, { path: b, data: { quantity: 2 } },
  ]), /injected/)
  assert.equal(readFileSync(a, 'utf8'), '{"quantity":3}')
  assert.equal(readFileSync(b, 'utf8'), '{"quantity":1}')
  transaction.assertAvailable()
})

test('an interrupted rollback blocks access until restart recovery', () => {
  const { dir, a, b } = setup('restart')
  let calls = 0
  const transaction = createFileTransaction(dir, {
    writeAtomic(path, data) {
      if (++calls === 3 || calls === 4) throw new Error('injected failure')
      writeAtomic(path, data)
    },
  })
  assert.throws(() => transaction.commit([
    { path: a, data: { quantity: 2 } }, { path: b, data: { quantity: 2 } },
  ]), /requires intervention/)
  assert.throws(() => transaction.assertAvailable(), /requires recovery/)
  const restarted = createFileTransaction(dir)
  restarted.recover()
  restarted.assertAvailable()
  assert.equal(readFileSync(a, 'utf8'), '{"quantity":3}')
  assert.equal(readFileSync(b, 'utf8'), '{"quantity":1}')
})
