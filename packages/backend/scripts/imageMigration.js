import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, open, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Writable } from 'node:stream'
import { isDeepStrictEqual } from 'node:util'
import yauzl from 'yauzl'
import sharp from 'sharp'
import { findNodeAtLocation, parseTree } from 'jsonc-parser'
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'

export const WIDTHS = [32, 128, 384, 640, 1024, 2048]
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const SOURCE_PATH = new RegExp(`^/(${UUID})/0_([0-3])(?:_\\d+_N)?\\.(?:png|jpe?g|webp)$`, 'i')
const EXPORT_NAME = new RegExp(`(?:^|_)(${UUID})_([0-3])\\.(png|jpe?g|webp)$`, 'i')
const URLS = /https:\/\/cdn\.midjourney\.com\/[^\s"'<>\\]+/gi
const MAX_ENTRIES = 100000
const MAX_SOURCE_BYTES = 100 * 1024 * 1024
const MAX_PIXELS = 100_000_000
const CACHE_CONTROL = 'public, max-age=31536000, immutable'

const hash = data => createHash('sha256').update(data).digest('hex')

export function sourceIdentity(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'cdn.midjourney.com') return null
    const match = url.pathname.match(SOURCE_PATH)
    return match ? `${match[1].toLowerCase()}/${match[2]}` : null
  } catch {
    return null
  }
}

export function exportIdentity(filename) {
  const match = path.posix.basename(filename).match(EXPORT_NAME)
  return match ? `${match[1].toLowerCase()}/${match[2]}` : null
}

function visit(value, fn, root = true) {
  if (typeof value === 'string') return fn(value)
  if (Array.isArray(value)) return value.map(item => visit(item, fn, false))
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (!root || key !== 'imageMigration') value[key] = visit(value[key], fn, false)
    }
  }
  return value
}

export function collectReferences(record) {
  const references = new Map()
  visit(record, value => {
    for (const match of value.matchAll(URLS)) references.set(match[0], (references.get(match[0]) || 0) + 1)
    return value
  })
  return references
}

export function initializeRecord(record) {
  const references = collectReferences(record)
  if (!references.size && !record.imageMigration) return { changed: false, conflicts: [] }
  const before = JSON.stringify(record.imageMigration)
  const state = record.imageMigration || { migrated: false, images: [] }
  if (!state || typeof state !== 'object' || !Array.isArray(state.images)) throw new Error('Invalid imageMigration metadata')
  const originals = new Set()
  for (const image of state.images) {
    if (!image || typeof image.originalUrl !== 'string' || typeof image.migrated !== 'boolean' ||
        !(image.targetUrl === null || typeof image.targetUrl === 'string') || originals.has(image.originalUrl)) {
      throw new Error('Invalid or duplicate imageMigration entry')
    }
    originals.add(image.originalUrl)
  }
  for (const url of references.keys()) {
    if (!originals.has(url)) state.images.push({ originalUrl: url, migrated: false, targetUrl: null })
  }
  const strings = []
  visit(record, value => { strings.push(value); return value })
  const conflicts = []
  for (const image of state.images) {
    const sourcePresent = references.has(image.originalUrl)
    const targetPresent = image.targetUrl && strings.some(value => value.includes(image.targetUrl))
    if ((image.migrated && (!image.targetUrl || sourcePresent || !targetPresent)) ||
        (!image.migrated && !sourcePresent)) {
      conflicts.push(image.originalUrl)
    }
  }
  state.migrated = state.images.length > 0 && state.images.every(image => image.migrated) && conflicts.length === 0
  record.imageMigration = state
  return { changed: before !== JSON.stringify(state), conflicts }
}

export function migrateRecord(record, targets) {
  const { conflicts } = initializeRecord(record)
  const conflictSet = new Set(conflicts)
  const eligible = new Map()
  for (const image of record.imageMigration?.images || []) {
    const target = targets.get(image.originalUrl)
    if (target && !image.migrated && !conflictSet.has(image.originalUrl)) eligible.set(image.originalUrl, target)
  }
  const counts = new Map()
  let replacements = 0
  visit(record, value => value.replace(URLS, url => {
    const target = eligible.get(url)
    if (!target) return url
    counts.set(url, (counts.get(url) || 0) + 1)
    replacements++
    return target
  }))
  for (const image of record.imageMigration?.images || []) {
    if (counts.has(image.originalUrl)) {
      image.targetUrl = eligible.get(image.originalUrl)
      image.migrated = true
    }
  }
  const checked = initializeRecord(record)
  return { replacements, conflicts: checked.conflicts }
}

export async function* jsonFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  entries.sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (entry.isSymbolicLink()) throw new Error(`Symlinks are not allowed in dataset: ${full}`)
    if (entry.isDirectory()) yield* jsonFiles(full)
    else if (entry.isFile() && entry.name.endsWith('.json')) yield full
  }
}

export async function readRecord(file) {
  const bytes = await readFile(file)
  const text = bytes.toString('utf8')
  const record = JSON.parse(text)
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error(`Expected a JSON object in ${file}`)
  }
  return { record, text, version: hash(bytes) }
}

export function renderRecord(text, before, after) {
  const tree = parseTree(text)
  if (!tree || tree.type !== 'object') throw new Error('Expected a JSON object')
  const edits = []
  function collect(oldValue, newValue, location = []) {
    if (location.length === 1 && location[0] === 'imageMigration') return
    if (typeof oldValue === 'string' && oldValue !== newValue) {
      const node = findNodeAtLocation(tree, location)
      if (!node) throw new Error('Cannot locate JSON value')
      edits.push({ offset: node.offset, length: node.length, value: JSON.stringify(newValue) })
    } else if (oldValue && newValue && typeof oldValue === 'object' && typeof newValue === 'object') {
      for (const key of Object.keys(oldValue)) collect(oldValue[key], newValue[key], [...location, Array.isArray(oldValue) ? Number(key) : key])
    }
  }
  collect(before, after)
  const migration = findNodeAtLocation(tree, ['imageMigration'])
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const first = tree.children?.[0]
  const lineStart = first ? text.lastIndexOf('\n', first.offset - 1) + 1 : 0
  const leading = first ? text.slice(lineStart, first.offset) : ''
  const indent = /^[ \t]+$/.test(leading) ? leading : '  '
  const value = JSON.stringify(after.imageMigration, null, 2).replace(/\n/g, eol + indent)
  if (migration) {
    edits.push({ offset: migration.offset, length: migration.length, value })
  } else {
    const last = tree.children?.at(-1)
    const offset = last ? last.offset + last.length : tree.offset + 1
    const remaining = text.slice(offset, tree.offset + tree.length - 1)
    edits.push({ offset, length: 0, value: `${last ? ',' : ''}${eol}${indent}"imageMigration": ${value}${remaining ? '' : eol}` })
  }
  let result = text
  for (const edit of edits.sort((a, b) => b.offset - a.offset)) {
    result = result.slice(0, edit.offset) + edit.value + result.slice(edit.offset + edit.length)
  }
  if (!isDeepStrictEqual(JSON.parse(result), after)) throw new Error('JSON patch does not match intended record')
  return result
}

export async function atomicWrite(file, content, expectedVersion) {
  const current = await readFile(file)
  if (hash(current) !== expectedVersion) throw new Error(`File changed since scan: ${file}`)
  const temporary = `${file}.migration-${randomUUID()}.tmp`
  try {
    const handle = await open(temporary, 'wx', (await lstat(file)).mode & 0o777)
    try {
      await handle.writeFile(content)
      await handle.sync()
    } finally {
      await handle.close()
    }
    if (hash(await readFile(file)) !== expectedVersion) throw new Error(`File changed before commit: ${file}`)
    await rename(temporary, file)
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}

export async function inventory(directory) {
  const files = []
  const identities = new Map()
  let references = 0
  let unsupported = 0
  for await (const file of jsonFiles(directory)) {
    const { record, text, version } = await readRecord(file)
    const original = structuredClone(record)
    const found = collectReferences(record)
    if (!found.size && !record.imageMigration) continue
    const result = initializeRecord(record)
    for (const [url, count] of found) {
      references += count
      const identity = sourceIdentity(url)
      if (!identity) { unsupported += count; continue }
      if (!identities.has(identity)) identities.set(identity, [])
      identities.get(identity).push({ file, url, count })
    }
    files.push({ file, version, record, original, text, changed: result.changed, conflicts: result.conflicts })
  }
  return { files, identities, references, unsupported }
}

function openZip(file) {
  return new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true, autoClose: false, strictFileNames: true }, (error, zip) => error ? reject(error) : resolve(zip))
  })
}

export async function indexZip(file) {
  const zip = await openZip(file)
  const byIdentity = new Map()
  let count = 0
  let unmatched = 0
  try {
    await new Promise((resolve, reject) => {
      zip.on('error', reject)
      zip.on('end', resolve)
      zip.on('entry', entry => {
        try {
          if (++count > MAX_ENTRIES) throw new Error(`ZIP exceeds ${MAX_ENTRIES} entries`)
          const name = entry.fileName
          const mode = entry.externalFileAttributes >>> 16
          if (name.startsWith('/') || /^[a-z]:/i.test(name) || name.includes('\\') ||
              name.split('/').some(part => part === '..') || (mode & 0o170000) === 0o120000 ||
              (entry.generalPurposeBitFlag & 1)) throw new Error(`Unsafe ZIP entry: ${name}`)
          if (!name.endsWith('/')) {
            const identity = exportIdentity(name)
            if (identity) {
              if (!byIdentity.has(identity)) byIdentity.set(identity, [])
              byIdentity.get(identity).push(entry)
            } else unmatched++
          }
          zip.readEntry()
        } catch (error) { reject(error) }
      })
      zip.readEntry()
    })
    return { zip, byIdentity, count, unmatched }
  } catch (error) {
    zip.close()
    throw error
  }
}

export async function entryBytes(zip, entry) {
  if (entry.uncompressedSize > MAX_SOURCE_BYTES) throw new Error(`Image exceeds ${MAX_SOURCE_BYTES} bytes: ${entry.fileName}`)
  const stream = await new Promise((resolve, reject) => zip.openReadStream(entry, (error, value) => error ? reject(error) : resolve(value)))
  const chunks = []
  let size = 0
  await pipeline(stream, new Writable({
    write(chunk, _encoding, callback) {
      size += chunk.length
      if (size > MAX_SOURCE_BYTES) return callback(new Error(`Image exceeds ${MAX_SOURCE_BYTES} bytes`))
      chunks.push(chunk)
      callback()
    }
  }))
  if (size !== entry.uncompressedSize) throw new Error(`Unexpected ZIP entry size: ${entry.fileName}`)
  return Buffer.concat(chunks, size)
}

export async function makeObjects(identity, entry, bytes) {
  const source = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
  const metadata = await source.metadata()
  const extension = path.extname(entry.fileName).slice(1).toLowerCase().replace('jpeg', 'jpg')
  const formats = { png: 'png', jpg: 'jpeg', webp: 'webp' }
  if (metadata.format !== formats[extension] || !metadata.width || !metadata.height ||
      metadata.width * metadata.height > MAX_PIXELS || (metadata.pages || 1) !== 1) {
    throw new Error(`Invalid image or filename extension: ${entry.fileName}`)
  }
  const prefix = `midjourney/v1/${identity}/${hash(bytes)}`
  const objects = [{ key: `${prefix}/original.${extension}`, bytes, type: `image/${metadata.format}` }]
  for (const width of WIDTHS) {
    const variant = await sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
      .rotate().resize({ width, height: width, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 }).toBuffer()
    const info = await sharp(variant).metadata()
    if (info.format !== 'webp' || !info.width || !info.height || info.width > width || info.height > width) {
      throw new Error(`Invalid generated variant for ${entry.fileName}, width ${width}`)
    }
    objects.push({ key: `${prefix}/w${width}.webp`, bytes: variant, type: 'image/webp' })
  }
  return objects
}

async function digestStream(stream, limit = Infinity) {
  const digest = createHash('sha256')
  let bytes = 0
  for await (const chunk of stream) {
    bytes += chunk.length
    if (bytes > limit) throw new Error('Verification response exceeds expected object size')
    digest.update(chunk)
  }
  return digest.digest('hex')
}

export async function uploadObjects(client, bucket, publicBase, objects, fetchFn = fetch) {
  for (const object of objects) {
    const expected = hash(object.bytes)
    let head
    try {
      head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: object.key }))
    } catch (error) {
      if (error.$metadata?.httpStatusCode !== 404 && error.name !== 'NotFound' && error.name !== 'NoSuchKey') throw error
    }
    if (!head) {
      try {
        await client.send(new PutObjectCommand({
          Bucket: bucket, Key: object.key, Body: object.bytes, ContentType: object.type,
          ContentMD5: createHash('md5').update(object.bytes).digest('base64'),
          CacheControl: CACHE_CONTROL, IfNoneMatch: '*', Metadata: { sha256: expected }
        }))
      } catch (error) {
        if (error.$metadata?.httpStatusCode !== 412) throw error
      }
      head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: object.key }))
    }
    if (head.ContentLength !== object.bytes.length || head.ContentType !== object.type ||
        head.CacheControl !== CACHE_CONTROL || head.Metadata?.sha256 !== expected) {
      throw new Error(`Existing object does not match expected metadata: ${object.key}`)
    }
    const stored = await client.send(new GetObjectCommand({ Bucket: bucket, Key: object.key }))
    if (await digestStream(stored.Body, object.bytes.length) !== expected) throw new Error(`R2 checksum mismatch: ${object.key}`)
    const publicUrl = `${publicBase.replace(/\/$/, '')}/${object.key}`
    const response = await fetchFn(publicUrl, { redirect: 'error', signal: AbortSignal.timeout(30000) })
    if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== object.type ||
        !response.headers.get('cache-control')?.includes('immutable') ||
        !response.body || await digestStream(response.body, object.bytes.length) !== expected) {
      throw new Error(`Public verification failed: ${publicUrl} (${response.status})`)
    }
  }
}

export async function writePrivateReport(file, report) {
  const temporary = `${file}.migration-${randomUUID()}.tmp`
  try {
    await writeFile(temporary, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
    await rename(temporary, file)
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}

export function fileHash(file) {
  return digestStream(createReadStream(file))
}
