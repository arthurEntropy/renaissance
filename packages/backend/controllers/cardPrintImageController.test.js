import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isAllowedCardPrintImageUrl,
  readLimitedImageBody,
} from './cardPrintImageController.js'

test('allows configured Renaissance HTTPS image hosts', () => {
  assert.equal(
    isAllowedCardPrintImageUrl('https://images.renaissancegame.com/midjourney/card.png'),
    true,
  )
})

test('rejects insecure, private, and unapproved image hosts', () => {
  assert.equal(isAllowedCardPrintImageUrl('http://images.renaissancegame.com/card.png'), false)
  assert.equal(isAllowedCardPrintImageUrl('https://127.0.0.1/card.png'), false)
  assert.equal(isAllowedCardPrintImageUrl('https://example.com/card.png'), false)
  assert.equal(isAllowedCardPrintImageUrl('https://images.renaissancegame.com:8443/card.png'), false)
  assert.equal(isAllowedCardPrintImageUrl('https://user@images.renaissancegame.com/card.png'), false)
  assert.equal(isAllowedCardPrintImageUrl('not a URL'), false)
})

test('streams print images while enforcing the byte limit', async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]))
      controller.enqueue(new Uint8Array([4, 5]))
      controller.close()
    },
  })
  assert.deepEqual(await readLimitedImageBody(stream, 5), Buffer.from([1, 2, 3, 4, 5]))
  const oversized = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]))
      controller.enqueue(new Uint8Array([4, 5]))
      controller.close()
    },
  })
  await assert.rejects(
    readLimitedImageBody(oversized, 4),
    (error) => error.code === 'CARD_PRINT_IMAGE_TOO_LARGE',
  )
})
