import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { preserveImageMigration } from './imageMigrationSave.js'
import { saveFile } from './fileService.js'

test('preserves server migration metadata and rejects stale embedded originals', () => {
  const originalUrl = 'https://cdn.midjourney.com/job/0_3.png'
  const migration = { migrated: true, images: [{ originalUrl, migrated: true, targetUrl: 'https://images.example.com/original.png' }] }
  const existing = { imageMigration: migration }
  const incoming = { nested: ['https://images.example.com/original.png'], imageMigration: { images: [] } }
  preserveImageMigration(incoming, existing)
  assert.deepEqual(incoming.imageMigration, migration)
  assert.throws(() => preserveImageMigration({ nested: [`old ${originalUrl}`] }, existing), { code: 'IMAGE_MIGRATION_CONFLICT' })
})

test('does not reject untracked edits or unmigrated references', () => {
  const migration = { migrated: false, images: [{ originalUrl: 'https://cdn.midjourney.com/job/0_3.png', migrated: false, targetUrl: null }] }
  const incoming = { imageUrl: migration.images[0].originalUrl }
  preserveImageMigration(incoming, { imageMigration: migration })
  assert.deepEqual(incoming.imageMigration, migration)
})

test('ordinary entity saves retain metadata and reject stale image URLs', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'renaissance-image-save-'))
  try {
    const file = path.join(directory, 'example.json')
    const migration = { migrated: true, images: [{
      originalUrl: 'https://cdn.midjourney.com/job/0_3.png', migrated: true, targetUrl: 'https://images.example.com/original.png'
    }] }
    await writeFile(file, JSON.stringify({ id: 'one', name: 'Example', imageUrl: migration.images[0].targetUrl, imageMigration: migration }))
    saveFile({ id: 'one', name: 'Example', imageUrl: migration.images[0].targetUrl }, directory, 'Example', 'one')
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).imageMigration, migration)
    assert.throws(() => saveFile({ id: 'one', name: 'Example', imageUrl: migration.images[0].originalUrl }, directory, 'Example', 'one'),
      { code: 'IMAGE_MIGRATION_CONFLICT' })
    assert.equal(JSON.parse(await readFile(file, 'utf8')).imageUrl, migration.images[0].targetUrl)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
