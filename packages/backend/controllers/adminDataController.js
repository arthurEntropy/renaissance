import { mkdir, readdir, readFile, rm } from 'node:fs/promises'
import { closeSync, createWriteStream, fsyncSync, openSync } from 'node:fs'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import * as tar from 'tar'
import { DATA_DIR, dataRestore } from '../utils/fileService.js'
import { isInternalDataPath } from '../utils/dataRestore.js'
import { restoreExclusively } from '../utils/maintenance.js'
import { isRecordId, isValidCharacterRecord } from '../utils/recordValidation.js'
import { isValidTabletopUpdate } from '../utils/tabletopValidation.js'

const MAX_EXTRACTED_BYTES = 512 * 1024 * 1024
const MAX_ENTRIES = 100000
let importing = false

const badArchive = (message) => Object.assign(new Error(message), { status: 400 })

export const exportData = async (req, res) => {
  try {
    const date = new Date().toISOString().slice(0, 10)
    const filename = `renaissance-data-${date}.tar.gz`

    res.setHeader('Content-Type', 'application/gzip')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)

    const tarStream = Readable.fromWeb(tar.c({
      gzip: true, cwd: DATA_DIR, filter: (path) => !isInternalDataPath(path),
    }, ['./']))
    tarStream.on('error', (err) => {
      console.error('Export stream error:', err)
      if (!res.headersSent) res.status(500).json({ error: 'Failed to export data' })
      else res.destroy(err)
    })
    tarStream.pipe(res)
  } catch (error) {
    console.error('Error exporting data:', error)
    if (!res.headersSent) res.status(500).json({ error: 'Failed to export data' })
  }
}

const CHARACTER_DIRECTORIES = new Set(['characters', 'playerCharacters', 'npcs', 'beasts', 'beastInstances'])
const IDENTITY_DIRECTORIES = new Set([...CHARACTER_DIRECTORIES, 'campaigns', 'tabletops', 'users'])

function isValidImportedRecord(category, value, seen) {
  if (!IDENTITY_DIRECTORIES.has(category)) return true
  if (!isRecordId(value.id)) return false
  if (!seen.has(category)) seen.set(category, new Set())
  const ids = seen.get(category)
  if (ids.has(String(value.id))) return false
  ids.add(String(value.id))
  if (CHARACTER_DIRECTORIES.has(category)) return isValidCharacterRecord(value)
  if (category === 'campaigns') return Array.isArray(value.members)
  if (category === 'tabletops') {
    return isRecordId(value.campaignId) && isValidTabletopUpdate(value) &&
      (value.revision === undefined || (Number.isSafeInteger(value.revision) && value.revision >= 0)) &&
      (value.rollLogVersion === undefined || (Number.isSafeInteger(value.rollLogVersion) && value.rollLogVersion >= 0)) &&
      (value.rollLog === undefined || (Array.isArray(value.rollLog) && value.rollLog.length <= 100 &&
        value.rollLog.every((entry) => entry && typeof entry === 'object' && !Array.isArray(entry) && isRecordId(entry.id))))
  }
  return true
}

async function validateAndSync(directory, category = null, seen = new Map()) {
  let jsonCount = 0
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      jsonCount += await validateAndSync(path, category ?? entry.name, seen)
    } else if (entry.isFile()) {
      if (entry.name.toLowerCase().endsWith('.json')) {
        let value
        try { value = JSON.parse(await readFile(path, 'utf8')) } catch {
          throw badArchive('Archive contains invalid JSON')
        }
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          throw badArchive('Archive JSON records must be objects')
        }
        if (!isValidImportedRecord(category, value, seen)) {
          throw badArchive(`Archive contains invalid or duplicate ${category} records`)
        }
        jsonCount++
      }
      const fd = openSync(path, 'r')
      try { fsyncSync(fd) } finally { closeSync(fd) }
    } else {
      throw badArchive('Archive contains an unsupported file type')
    }
  }
  const fd = openSync(directory, 'r')
  try { fsyncSync(fd) } finally { closeSync(fd) }
  return jsonCount
}

export const importData = async (req, res, disconnectSockets = () => {}) => {
  if (importing) return res.status(409).json({ error: 'A data import is already in progress' })
  if (!Buffer.isBuffer(req.body) || !req.body.length) {
    return res.status(400).json({ error: 'A gzip archive is required' })
  }
  importing = true
  const incoming = join(dataRestore.workspace, 'incoming')
  const archivePath = join(dataRestore.workspace, 'incoming.tar')
  let responseStatus = 200
  let responseBody
  try {
    dataRestore.assertAvailable()
    await mkdir(dataRestore.workspace, { recursive: true, mode: 0o700 })
    await rm(incoming, { recursive: true, force: true })
    await mkdir(incoming)
    let bytes = 0
    let entries = 0
    const paths = new Set()
    const limit = new Transform({
      transform(chunk, encoding, callback) {
        bytes += chunk.length
        callback(bytes > MAX_EXTRACTED_BYTES ? badArchive('Archive exceeds extracted size limit') : null, chunk)
      },
    })
    try {
      await pipeline(Readable.from([req.body]), createGunzip(), limit, createWriteStream(archivePath, { mode: 0o600 }))
      await tar.x({
          file: archivePath,
          cwd: incoming,
          strict: true,
          filter: (path, entry) => {
            if (++entries > MAX_ENTRIES) throw badArchive('Archive contains too many entries')
            const normalized = path.replace(/^(\.\/)+/, '').replace(/\/$/, '')
            if (!normalized && entry.type === 'Directory') return true
            if (!normalized || normalized.startsWith('/') || normalized.includes('\\') ||
                normalized.split('/').some((part) => !part || part === '.' || part === '..') ||
                isInternalDataPath(normalized) || !['File', 'Directory'].includes(entry.type) ||
                paths.has(normalized)) {
              throw badArchive('Archive contains an unsafe or duplicate entry')
            }
            paths.add(normalized)
            return true
          },
      })
    } catch (error) {
      if (error.status) throw error
      if (error.code?.startsWith('Z_') || error.tarCode) throw badArchive('Invalid gzip archive')
      throw error
    }
    if (!await validateAndSync(incoming)) throw badArchive('Archive contains no JSON records')
    const liveDirectories = (await readdir(DATA_DIR, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && !isInternalDataPath(entry.name))
      .map((entry) => entry.name)
    const archiveDirectories = new Set((await readdir(incoming, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory()).map((entry) => entry.name))
    if (liveDirectories.some((name) => !archiveDirectories.has(name))) {
      throw badArchive('Archive is missing a current data directory')
    }
    restoreExclusively(req, disconnectSockets, () => dataRestore.commit())
    responseBody = { message: 'Data imported successfully. All clients must reload.' }
  } catch (error) {
    console.error('Error importing data:', error)
    responseStatus = error.status || 500
    responseBody = { error: error.status ? error.message : 'Failed to import data' }
  } finally {
    try {
      dataRestore.assertAvailable()
      await rm(incoming, { recursive: true, force: true })
      await rm(archivePath, { force: true })
    } catch (error) {
      console.error('Import staging retained for recovery:', error)
    }
    importing = false
  }
  res.status(responseStatus).json(responseBody)
}
