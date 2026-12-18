import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import sharp from 'sharp'
import {
  atomicWrite, collectReferences, entryBytes, exportIdentity, indexZip, initializeRecord, inventory,
  makeObjects, migrateRecord, renderRecord, sourceIdentity, uploadObjects
} from './imageMigration.js'

const uuid = 'b380594a-e352-4deb-b7b0-c3fff0095472'
const original = `https://cdn.midjourney.com/${uuid}/0_3.png`
const variant = `https://cdn.midjourney.com/${uuid}/0_3_384_N.webp?version=1`

function zipFile(name, bytes) {
  const filename = Buffer.from(name)
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)
  local.writeUInt32LE(bytes.length, 18)
  local.writeUInt32LE(bytes.length, 22)
  local.writeUInt16LE(filename.length, 26)
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(20, 4)
  central.writeUInt16LE(20, 6)
  central.writeUInt32LE(bytes.length, 20)
  central.writeUInt32LE(bytes.length, 24)
  central.writeUInt16LE(filename.length, 28)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(central.length + filename.length, 12)
  end.writeUInt32LE(local.length + filename.length + bytes.length, 16)
  return Buffer.concat([local, filename, bytes, central, filename, end])
}

test('matches UUID and grid index without guessing unsupported shapes', () => {
  assert.equal(sourceIdentity(variant), `${uuid}/3`)
  assert.equal(exportIdentity(`folder/prompt_${uuid.toUpperCase()}_3.png`), `${uuid}/3`)
  assert.equal(sourceIdentity(`https://cdn.midjourney.com/${uuid}/0_4.png`), null)
  assert.equal(exportIdentity(`prompt_${uuid}_4.png`), null)
})

test('initializes nested references idempotently and replaces only exact URLs', () => {
  const record = { urls: [original, original, variant], text: `image ${original} end` }
  assert.equal(initializeRecord(record).changed, true)
  assert.equal(record.imageMigration.images.length, 2)
  assert.equal(initializeRecord(record).changed, false)
  const target1 = 'https://images.example.com/original.png'
  const target2 = 'https://images.example.com/other.png'
  const result = migrateRecord(record, new Map([[original, target1], [variant, target2]]))
  assert.equal(result.replacements, 4)
  assert.deepEqual(record.urls, [target1, target1, target2])
  assert.equal(record.text, `image ${target1} end`)
  assert.equal(record.imageMigration.migrated, true)
  assert.deepEqual(record.imageMigration.images.map(image => image.originalUrl), [original, variant])
  assert.equal(initializeRecord(record).changed, false)
})

test('preserves query-string distinctions and reports removed references as conflicts', () => {
  const query = `${original}?v=2`
  const record = { images: [original, query] }
  initializeRecord(record)
  const result = migrateRecord(record, new Map([[original, 'https://images.example.com/one']]))
  assert.equal(result.replacements, 1)
  assert.deepEqual(record.images, ['https://images.example.com/one', query])
  record.images.pop()
  assert.deepEqual(initializeRecord(record).conflicts, [query])
  assert.equal(record.imageMigration.migrated, false)
})

test('patches image fields and metadata without reformatting unrelated JSON', () => {
  const text = `{\n    "images" : [ "${original}",  "${variant}" ],\n    "values": [1,2,3]\n}\n`
  const before = JSON.parse(text)
  const initialized = structuredClone(before)
  initializeRecord(initialized)
  const initialText = renderRecord(text, before, initialized)
  assert.ok(initialText.includes('"values": [1,2,3]'))
  assert.ok(initialText.includes(`"images" : [ "${original}",  "${variant}" ]`))
  const updated = structuredClone(initialized)
  migrateRecord(updated, new Map([[original, 'https://images.example.com/original.png']]))
  const result = renderRecord(initialText, initialized, updated)
  assert.ok(result.includes('"values": [1,2,3]'))
  assert.ok(result.includes(`"images" : [ "https://images.example.com/original.png",  "${variant}" ]`))
  assert.deepEqual(JSON.parse(result), updated)
})

test('offline image pipeline verifies variants, retries and file version conflicts', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'renaissance-image-test-'))
  try {
    const data = path.join(directory, 'data')
    await mkdir(data)
    const file = path.join(data, 'record.json')
    await writeFile(file, JSON.stringify({ image: original }))
    const bytes = await sharp({ create: { width: 50, height: 25, channels: 3, background: '#ff00ff' } }).png().toBuffer()
    const zip = path.join(directory, 'batch.zip')
    await writeFile(zip, zipFile(`prompt_${uuid}_3.png`, bytes))
    const archive = await indexZip(zip)
    try {
      const entry = archive.byIdentity.get(`${uuid}/3`)[0]
      const objects = await makeObjects(`${uuid}/3`, entry, await entryBytes(archive.zip, entry))
      assert.equal(objects.length, 7)
      const small = await sharp(objects[1].bytes).metadata()
      const large = await sharp(objects[6].bytes).metadata()
      assert.equal(small.width, 32)
      assert.equal(large.width, 50)
      assert.equal(large.height, 25)
      const stored = new Map()
      let writes = 0
      const client = { async send(command) {
        const key = command.input.Key
        if (command instanceof PutObjectCommand) {
          writes++
          stored.set(key, command.input)
          return {}
        }
        const object = stored.get(key)
        if (!object) throw Object.assign(new Error('missing'), { name: 'NotFound' })
        if (command instanceof HeadObjectCommand) {
          return { ContentLength: object.Body.length, ContentType: object.ContentType,
            CacheControl: object.CacheControl, Metadata: object.Metadata }
        }
        return { Body: Readable.from([object.Body]) }
      } }
      const fetchFn = async url => {
        const object = stored.get(new URL(url).pathname.slice(1))
        return new Response(object.Body, { headers: { 'content-type': object.ContentType, 'cache-control': object.CacheControl } })
      }
      await uploadObjects(client, 'bucket', 'https://images.example.com', objects, fetchFn)
      await uploadObjects(client, 'bucket', 'https://images.example.com', objects, fetchFn)
      assert.equal(writes, 7)
      stored.get(objects[0].key).Body = Buffer.from('wrong')
      await assert.rejects(uploadObjects(client, 'bucket', 'https://images.example.com', objects, fetchFn), /does not match/)

      const scan = await inventory(data)
      const item = scan.files[0]
      const target = `https://images.example.com/${objects[0].key}`
      migrateRecord(item.record, new Map([[original, target]]))
      await atomicWrite(file, JSON.stringify(item.record), item.version)
      await assert.rejects(atomicWrite(file, '{}', item.version), /changed/)
      const saved = JSON.parse(await readFile(file, 'utf8'))
      assert.equal(saved.image, target)
      assert.equal(saved.imageMigration.images[0].originalUrl, original)
      assert.equal(collectReferences(saved).size, 0)
    } finally {
      archive.zip.close()
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('rejects unsafe ZIP paths', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'renaissance-image-test-'))
  try {
    const zip = path.join(directory, 'unsafe.zip')
    await writeFile(zip, zipFile('../escape.png', Buffer.from('bad')))
    await assert.rejects(indexZip(zip), /invalid relative path|Unsafe ZIP entry/i)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('S3 SDK uploads conditionally and verifies authenticated and public reads', async () => {
  const saved = new Map()
  let puts = 0
  const server = createServer(async (req, res) => {
    const key = new URL(req.url, 'http://localhost').pathname
    const existing = saved.get(key)
    if (req.method === 'PUT') {
      if (existing && req.headers['if-none-match'] === '*') return res.writeHead(412).end()
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      saved.set(key, { body: Buffer.concat(chunks), headers: req.headers })
      puts++
      return res.writeHead(200).end()
    }
    if (!existing) return res.writeHead(404).end()
    res.setHeader('content-type', existing.headers['content-type'])
    res.setHeader('cache-control', existing.headers['cache-control'])
    res.setHeader('content-length', existing.body.length)
    res.setHeader('x-amz-meta-sha256', existing.headers['x-amz-meta-sha256'])
    if (req.method === 'HEAD') return res.writeHead(200).end()
    res.writeHead(200).end(existing.body)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const endpoint = `http://127.0.0.1:${server.address().port}`
  const client = new S3Client({
    region: 'auto', endpoint, forcePathStyle: true,
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED'
  })
  try {
    const objects = [{ key: 'example/original.png', bytes: Buffer.from('image bytes'), type: 'image/png' }]
    await uploadObjects(client, 'bucket', `${endpoint}/bucket`, objects)
    await uploadObjects(client, 'bucket', `${endpoint}/bucket`, objects)
    assert.equal(puts, 1)
    assert.equal(saved.get('/bucket/example/original.png').headers['if-none-match'], '*')
    assert.ok(saved.get('/bucket/example/original.png').headers['content-md5'])
  } finally {
    client.destroy()
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})
