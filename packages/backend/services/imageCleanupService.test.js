import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createImageCleanupService } from './imageCleanupService.js'

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const upload = n => `uploads/${uuid(n)}.webp`
const family = n => `midjourney/v1/${uuid(n)}/0/${'a'.repeat(64)}/`
const original = n => `${family(n)}original.png`
const variant = n => `${family(n)}w384.webp`
const object = Key => ({ Key, Size: 100, LastModified: new Date('2026-01-01T00:00:00Z') })

async function fixture(t, pages) {
  const root = await mkdtemp(join(tmpdir(), 'renaissance-image-cleanup-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const dataDir = join(root, 'data')
  const sourceDir = join(root, 'source')
  await mkdir(dataDir)
  await mkdir(sourceDir)
  const calls = []
  const client = {
    async send(command) {
      calls.push(command)
      if (command.constructor.name === 'ListObjectsV2Command') {
        const index = Number(command.input.ContinuationToken || 0)
        return { Contents: pages[index], IsTruncated: index + 1 < pages.length, NextContinuationToken: String(index + 1) }
      }
      return { Deleted: command.input.Delete.Objects }
    },
  }
  const service = createImageCleanupService({ client, bucket: 'bucket', publicBase: 'https://images.example.com', dataDir, sourceDirs: [sourceDir] })
  return { dataDir, sourceDir, calls, client, service }
}

test('finds unused uploads and migrated families across pages, preserving data and source references', async (t) => {
  const { dataDir, sourceDir, service } = await fixture(t, [
    [object(upload(1)), object(upload(2)), object(original(3)), object(variant(3))],
    [object(original(4)), object(variant(4)), object(original(5)), object(variant(5)), object('other/file.txt')],
  ])
  await mkdir(join(dataDir, 'nested'))
  await writeFile(join(dataDir, 'nested', 'record.json'), JSON.stringify({
    content: `<p><img src="https://images.example.com/${upload(1)}?v=1"></p>`,
    imageMigration: { images: [{ targetUrl: `https://images.example.com/${original(5)}` }] },
  }))
  await writeFile(join(sourceDir, 'style.css'), `background: url("https://images.example.com/${variant(3)}")`)
  await writeFile(join(dataDir, 'other.json'), JSON.stringify({ url: `https://images.example.com/${original(4).replaceAll('/', '%2F')}` }))

  const result = await service.scan()
  assert.deepEqual(result.images.map(image => image.id), [family(5), upload(2)])
  assert.equal(result.images[0].objectCount, 2)
  assert.equal(result.images[0].size, 200)
  assert.equal(result.skippedObjects, 1)
})

test('rechecks references before deletion and rejects stale or arbitrary selections', async (t) => {
  const { dataDir, calls, service } = await fixture(t, [[object(upload(1))]])
  assert.equal((await service.scan()).images.length, 1)
  await writeFile(join(dataDir, 'new.json'), JSON.stringify({ image: `https://images.example.com/${upload(1)}` }))
  await assert.rejects(service.remove([upload(1)]), { status: 409 })
  await assert.rejects(service.remove(['other/file.txt']), { status: 409 })
  assert.equal(calls.some(command => command.constructor.name === 'DeleteObjectsCommand'), false)
})

test('reports partial and unconfirmed R2 failures and deletes migrated objects together', async (t) => {
  const secondVariant = `${family(1)}w640.webp`
  const { calls, client, service } = await fixture(t, [[object(original(1)), object(variant(1)), object(secondVariant), object(upload(2))]])
  const send = client.send
  client.send = async command => {
    if (command.constructor.name === 'DeleteObjectsCommand') {
      calls.push(command)
      return { Deleted: [{ Key: original(1) }], Errors: [{ Key: variant(1), Message: 'Denied' }] }
    }
    return send(command)
  }
  const result = await service.remove([family(1)])
  const command = calls.find(call => call.constructor.name === 'DeleteObjectsCommand')
  assert.deepEqual(command.input.Delete.Objects.map(item => item.Key), [original(1), variant(1), secondVariant])
  assert.equal(result.deletedObjects, 1)
  assert.deepEqual(result.errors, [
    { key: variant(1), error: 'Denied' },
    { key: secondVariant, error: 'R2 did not confirm deletion' },
  ])
})

test('splits large deletions into R2 batches', async (t) => {
  const objects = Array.from({ length: 1001 }, (_, index) => object(upload(index + 1)))
  const { calls, service } = await fixture(t, [objects])
  const result = await service.remove(objects.map(item => item.Key))
  const batches = calls.filter(call => call.constructor.name === 'DeleteObjectsCommand')
  assert.deepEqual(batches.map(batch => batch.input.Delete.Objects.length), [1000, 1])
  assert.equal(result.deletedObjects, 1001)
  assert.deepEqual(result.errors, [])
})

test('fails closed on unreadable reference trees and invalid pagination', async (t) => {
  const { dataDir, calls, client, service } = await fixture(t, [[object(upload(1))]])
  await symlink('missing', join(dataDir, 'link'))
  await assert.rejects(service.scan(), /symbolic link/)
  assert.equal(calls.some(command => command.constructor.name === 'DeleteObjectsCommand'), false)
  await rm(join(dataDir, 'link'))
  client.send = async () => ({ Contents: [], IsTruncated: true })
  await assert.rejects(service.scan(), /pagination/)
})
