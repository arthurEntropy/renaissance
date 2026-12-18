import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { google } from 'googleapis'
import * as tar from 'tar'
import { DATA_GENERATION_HEADER, DATA_GENERATION_STALE } from '../../../shared/constants/dataGeneration.js'

const root = await mkdtemp(join(tmpdir(), 'renaissance-archives-'))
const dataDir = join(root, 'data')
await mkdir(dataDir)
process.env.DATA_DIR = dataDir
process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'test' })
process.env.GOOGLE_DRIVE_BACKUP_FOLDER_ID = 'test-folder'

const { exportData, importData } = await import('./adminDataController.js')
const { backupDataToDrive } = await import('../utils/backupService.js')
const { getDataGeneration, requireCurrentDataGeneration } = await import('../utils/maintenance.js')
const app = express()
app.use(requireCurrentDataGeneration)
app.get('/export', exportData)
app.post('/import', express.raw({ type: 'application/octet-stream' }), (req, res) => importData(req, res))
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
  const previousGeneration = getDataGeneration()
  const imported = await fetch(`${url}/import`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream', [DATA_GENERATION_HEADER]: previousGeneration },
    body: archive,
  })
  assert.equal(imported.status, 200)
  assert.equal(await readFile(join(dataDir, 'records', 'sample.json'), 'utf8'), '{"value":1}')
  assert.equal(await readFile(join(dataDir, '.restore', 'previous', 'records', 'sample.json'), 'utf8'), '{"value":2}')
  const stale = await fetch(`${url}/import`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream', [DATA_GENERATION_HEADER]: previousGeneration },
    body: archive,
  })
  assert.equal(stale.status, 409)
  assert.equal((await stale.json()).code, DATA_GENERATION_STALE)
  assert.equal(await readFile(join(dataDir, 'records', 'sample.json'), 'utf8'), '{"value":1}')
})

test('rejects invalid archives without replacing existing data', async () => {
  const imported = await fetch(`${url}/import`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream', [DATA_GENERATION_HEADER]: getDataGeneration() },
    body: 'not an archive',
  })

  assert.equal(imported.status, 400)
  assert.equal(await readFile(join(dataDir, 'records', 'sample.json'), 'utf8'), '{"value":1}')
})

test('rejects archives missing an existing data directory', async () => {
  const staging = join(root, 'incomplete')
  await mkdir(join(staging, 'other'), { recursive: true })
  await writeFile(join(staging, 'other', 'sample.json'), '{"value":3}')
  const chunks = []
  for await (const chunk of tar.c({ gzip: true, cwd: staging }, ['./'])) chunks.push(chunk)
  const imported = await fetch(`${url}/import`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream', [DATA_GENERATION_HEADER]: getDataGeneration() },
    body: Buffer.concat(chunks),
  })
  assert.equal(imported.status, 400)
  assert.equal(await readFile(join(dataDir, 'records', 'sample.json'), 'utf8'), '{"value":1}')
})

test('exports exclude internal journals and retained data', async () => {
  await mkdir(join(dataDir, '.transactions'), { recursive: true })
  await writeFile(join(dataDir, '.transactions', 'private.json'), '{}')
  const exported = await fetch(`${url}/export`)
  const entries = []
  await tar.t({ input: Buffer.from(await exported.arrayBuffer()), onentry: (entry) => entries.push(entry.path) })
  assert.ok(entries.some((entry) => entry.includes('records/sample.json')))
  assert.ok(entries.every((entry) => !entry.includes('.restore') && !entry.includes('.transactions')))
})

test('rejects invalid JSON and symbolic links without touching live data', async () => {
  const staging = join(root, 'bad-archive')
  await mkdir(staging)
  const upload = async () => {
    const stream = tar.c({ gzip: true, cwd: staging }, ['./'])
    const chunks = []
    for await (const chunk of stream) chunks.push(chunk)
    return fetch(`${url}/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', [DATA_GENERATION_HEADER]: getDataGeneration() },
      body: Buffer.concat(chunks),
    })

  }
  await writeFile(join(staging, 'invalid.json'), '{')
  assert.equal((await upload()).status, 400)
  await rm(join(staging, 'invalid.json'))
  await symlink('/etc/passwd', join(staging, 'link'))
  assert.equal((await upload()).status, 400)
  assert.equal(await readFile(join(dataDir, 'records', 'sample.json'), 'utf8'), '{"value":1}')
})

test('rejects invalid or duplicate identities and malformed tabletop records', async () => {
  const staging = join(root, 'bad-records')
  await mkdir(join(staging, 'records'), { recursive: true })
  await mkdir(join(staging, 'tabletops'))
  await writeFile(join(staging, 'records', 'sample.json'), '{"value":3}')
  const first = join(staging, 'tabletops', 'one.json')
  const second = join(staging, 'tabletops', 'two.json')
  const upload = async () => {
    const chunks = []
    for await (const chunk of tar.c({ gzip: true, cwd: staging }, ['./'])) chunks.push(chunk)
    return fetch(`${url}/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', [DATA_GENERATION_HEADER]: getDataGeneration() },
      body: Buffer.concat(chunks),
    })
  }
  await writeFile(first, JSON.stringify({ campaignId: 'campaign', items: [] }))
  assert.equal((await upload()).status, 400)
  await writeFile(first, JSON.stringify({ id: 'one', campaignId: 'campaign', items: [{ id: 'x', x: 'bad', y: 1 }] }))
  assert.equal((await upload()).status, 400)
  await writeFile(first, JSON.stringify({ id: 'one', campaignId: 'campaign', items: [] }))
  await writeFile(second, JSON.stringify({ id: 'one', campaignId: 'campaign', items: [] }))
  assert.equal((await upload()).status, 400)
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
