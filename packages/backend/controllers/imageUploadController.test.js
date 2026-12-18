import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { createImageUploadHandler } from './imageUploadController.js'

const env = {
  R2_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
  R2_BUCKET: 'test-bucket',
  R2_ACCESS_KEY_ID: 'test-key',
  R2_SECRET_ACCESS_KEY: 'test-secret',
  IMAGE_PUBLIC_BASE_URL: 'https://images.example.com',
}

function response() {
  return {
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
  }
}

test('uploads validated image as a public WebP object', async () => {
  const input = await sharp({ create: { width: 3, height: 2, channels: 3, background: '#ff0000' } }).png().toBuffer()
  let command
  const handler = createImageUploadHandler({ env, putObject: async value => { command = value } })
  const res = response()
  await handler({ body: input }, res)
  assert.equal(res.statusCode, 201)
  assert.match(res.body.url, /^https:\/\/images\.example\.com\/uploads\/[a-f0-9-]+\.webp$/)
  assert.equal(command.input.Bucket, 'test-bucket')
  assert.equal(command.input.Key, new URL(res.body.url).pathname.slice(1))
  assert.equal(command.input.ContentType, 'image/webp')
  assert.equal((await sharp(command.input.Body).metadata()).format, 'webp')
})

test('rejects invalid and unsupported files without uploading', async () => {
  let called = false
  const handler = createImageUploadHandler({ env, putObject: async () => { called = true } })
  for (const body of [Buffer.from('not an image'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), Buffer.alloc(0)]) {
    const res = response()
    await handler({ body }, res)
    assert.equal(res.statusCode, 400)
  }
  assert.equal(called, false)
})

test('reports configuration and storage failures without returning a URL', async () => {
  const input = await sharp({ create: { width: 1, height: 1, channels: 3, background: '#ffffff' } }).png().toBuffer()
  const handlers = [
    createImageUploadHandler({ env: {}, putObject: async () => {} }),
    createImageUploadHandler({ env, putObject: async () => { throw new Error('Storage unavailable') } }),
  ]
  for (const handler of handlers) {
    const res = response()
    await handler({ body: input }, res)
    assert.equal(res.statusCode, 500)
    assert.equal(res.body.url, undefined)
  }
})
