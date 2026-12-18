import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DeleteObjectsCommand, ListObjectsV2Command } from '@aws-sdk/client-s3'

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const UPLOAD = new RegExp(`^uploads/${UUID}\\.webp$`, 'i')
const MIGRATED = new RegExp(`^(midjourney/v1/${UUID}/[0-3]/[0-9a-f]{64}/)(?:original\\.(?:png|jpe?g|webp)|w(?:32|128|384|640|1024|2048)\\.webp)$`, 'i')
const REFERENCES = new RegExp(`uploads/${UUID}\\.webp|midjourney/v1/${UUID}/[0-3]/[0-9a-f]{64}/`, 'gi')
const MAX_SELECTION = 10000

function imageId(key) {
  if (UPLOAD.test(key)) return key
  return key.match(MIGRATED)?.[1] || null
}

function collectTextReferences(text, references) {
  const normalized = text.replace(/\\\//g, '/').replace(/\\u002f/gi, '/')
    .replace(/%2f/gi, '/').replace(/&#(?:47|x2f);|&sol;/gi, '/')
  for (const match of normalized.matchAll(REFERENCES)) references.add(match[0].toLowerCase())
}

function collectJsonReferences(value, references, root = true) {
  if (typeof value === 'string') collectTextReferences(value, references)
  else if (Array.isArray(value)) value.forEach(item => collectJsonReferences(item, references, false))
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (root && key === 'imageMigration') continue
      collectTextReferences(key, references)
      collectJsonReferences(item, references, false)
    }
  }
}

async function collectDirectory(directory, references, data) {
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isSymbolicLink()) throw new Error(`Cannot scan symbolic link: ${path}`)
    if (entry.isDirectory()) await collectDirectory(path, references, data)
    else if (entry.isFile()) {
      const contents = await readFile(path, 'utf8')
      if (data && entry.name.toLowerCase().endsWith('.json')) {
        collectJsonReferences(JSON.parse(contents), references)
      } else {
        collectTextReferences(contents, references)
      }
    } else {
      throw new Error(`Cannot scan non-regular file: ${path}`)
    }
  }
}

export function createImageCleanupService({ client, bucket, publicBase, dataDir, sourceDirs }) {
  async function scan() {
    const groups = new Map()
    let skippedObjects = 0
    let token
    do {
      const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }))
      for (const object of page.Contents || []) {
        if (typeof object.Key !== 'string') throw new Error('R2 returned an object without a key')
        const id = imageId(object.Key)
        if (!id) {
          skippedObjects++
          continue
        }
        if (!groups.has(id)) groups.set(id, [])
        groups.get(id).push(object)
      }
      const next = page.IsTruncated ? page.NextContinuationToken : undefined
      if (page.IsTruncated && (!next || next === token)) throw new Error('Invalid R2 pagination token')
      token = next
    } while (token)

    const references = new Set()
    for (const directory of sourceDirs) await collectDirectory(directory, references, false)
    await collectDirectory(dataDir, references, true)

    const images = []
    for (const [id, objects] of groups) {
      if (references.has(id.toLowerCase())) continue
      const preview = objects.find(object => /\/original\.(?:png|jpe?g|webp)$/i.test(object.Key)) || objects[0]
      images.push({
        id,
        url: `${publicBase}/${preview.Key}`,
        objectCount: objects.length,
        size: objects.reduce((total, object) => total + (object.Size || 0), 0),
        lastModified: objects.reduce((latest, object) => {
          const date = object.LastModified ? new Date(object.LastModified).toISOString() : null
          return date && (!latest || date > latest) ? date : latest
        }, null),
        keys: objects.map(object => object.Key),
      })
    }
    images.sort((a, b) => a.id.localeCompare(b.id))
    return { images, skippedObjects }
  }

  async function remove(ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length > MAX_SELECTION ||
        ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length) {
      throw Object.assign(new Error(`Select between 1 and ${MAX_SELECTION} distinct images`), { status: 400 })
    }
    const { images } = await scan()
    const available = new Map(images.map(image => [image.id, image]))
    if (ids.some(id => !available.has(id))) {
      throw Object.assign(new Error('Some selected images are no longer unused. Scan again before deleting.'), { status: 409 })
    }
    const keys = ids.flatMap(id => available.get(id).keys)
    const deleted = new Set()
    const errors = []
    for (let i = 0; i < keys.length; i += 1000) {
      const batch = keys.slice(i, i + 1000)
      try {
        const result = await client.send(new DeleteObjectsCommand({
          Bucket: bucket, Delete: { Objects: batch.map(Key => ({ Key })), Quiet: false },
        }))
        for (const object of result.Deleted || []) deleted.add(object.Key)
        for (const object of result.Errors || []) errors.push({ key: object.Key, error: object.Message || object.Code || 'R2 deletion failed' })
        const failed = new Set((result.Errors || []).map(object => object.Key))
        for (const key of batch) {
          if (!deleted.has(key) && !failed.has(key)) errors.push({ key, error: 'R2 did not confirm deletion' })
        }
      } catch (error) {
        console.error('R2 image deletion failed:', error)
        for (const key of batch) errors.push({ key, error: 'R2 deletion request failed' })
      }
    }
    return { deletedObjects: deleted.size, errors }
  }

  return { scan, remove }
}
