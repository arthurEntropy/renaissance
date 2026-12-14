import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { google } from 'googleapis'
import * as tar from 'tar'

const root = await mkdtemp(join(tmpdir(), 'renaissance-archives-'))
const dataDir = join(root, 'data')
await mkdir(dataDir)
process.env.DATA_DIR = dataDir
process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'test' })
process.env.GOOGLE_DRIVE_BACKUP_FOLDER_ID = 'test-folder'

const { exportData, importData } = await import('./adminDataController.js')
const { backupDataToDrive } = await import('../utils/backupService.js')
const app = express()
app.get('/export', exportData)
app.post('/import', express.raw({ type: 'application/octet-stream' }), importData)
const server = app.listen(0, '127.0.0.1')
await new Promise((resolve) => server.once('listening', resolve))
const url = `http://127.0.0.1:${server.address().port}`

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  await rm(root, { recursive: true, force: true })
})

test('exports and restores data through a gzip archive', async () => {
  await mkdir(join(dataDir, 'records'))
  await writeFile(join(dataDir, 'records', 'sample.json'), '{"value":1}')

  const exported = await fetch(`${url}/export`)
  assert.equal(exported.status, 200)
  assert.match(exported.headers.get('content-type'), /application\/gzip/)
  const archive = await exported.arrayBuffer()

  await writeFile(join(dataDir, 'records', 'sample.json'), '{"value":2}')
  const imported = await fetch(`${url}/import`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: archive,
  })
  assert.equal(imported.status, 200)
  assert.equal(await readFile(join(dataDir, 'records', 'sample.json'), 'utf8'), '{"value":1}')
})

test('rejects invalid archives without replacing existing data', async () => {
  const imported = await fetch(`${url}/import`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: 'not an archive',
  })
  assert.equal(imported.status, 500)
  assert.equal(await readFile(join(dataDir, 'records', 'sample.json'), 'utf8'), '{"value":1}')
})

test('streams a gzip backup to Google Drive', async () => {
  const originalDrive = google.drive
  let uploaded
  google.drive = () => ({
    files: {
      create: async ({ media }, callback) => {
        try {
          const chunks = []
          for await (const chunk of media.body) chunks.push(chunk)
          uploaded = Buffer.concat(chunks)
          callback(null, { data: { id: 'test-file' } })
        } catch (error) {
          callback(error)
        }
      },
    },
  })
  try {
    const result = await backupDataToDrive()
    assert.equal(result.fileId, 'test-file')
    const extracted = join(root, 'backup')
    await mkdir(extracted)
    await tar.x({ input: uploaded, cwd: extracted })
    assert.equal(await readFile(join(extracted, 'records', 'sample.json'), 'utf8'), '{"value":1}')
  } finally {
    google.drive = originalDrive
  }
})
