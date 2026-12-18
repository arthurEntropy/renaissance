import test from 'node:test'
import assert from 'node:assert/strict'
import { scanUnusedImages, deleteUnusedImages } from './adminImageCleanupController.js'

test('image cleanup remains disabled unless explicitly enabled', async (t) => {
  const previous = process.env.R2_IMAGE_CLEANUP_ENABLED
  delete process.env.R2_IMAGE_CLEANUP_ENABLED
  t.after(() => {
    if (previous === undefined) delete process.env.R2_IMAGE_CLEANUP_ENABLED
    else process.env.R2_IMAGE_CLEANUP_ENABLED = previous
  })
  for (const handler of [scanUnusedImages, deleteUnusedImages]) {
    const res = {
      status(code) { this.code = code; return this },
      json(body) { this.body = body; return this },
    }
    await handler({ body: { ids: ['example'] } }, res)
    assert.equal(res.code, 403)
    assert.match(res.body.error, /disabled/)
  }
})
