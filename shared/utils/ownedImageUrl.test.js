import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getOwnedImageVariant } from './ownedImageUrl.js'

const original = `https://images.renaissancegame.com/midjourney/v1/b380594a-e352-4deb-b7b0-c3fff0095472/3/${'a'.repeat(64)}/original.png`

test('resolves owned originals to the requested image variant', () => {
  assert.equal(getOwnedImageVariant(original, 384, 'https://images.renaissancegame.com'), original.replace('original.png', 'w384.webp'))
  assert.equal(getOwnedImageVariant(`${original}?old=1`, 32, 'https://images.renaissancegame.com'), original.replace('original.png', 'w32.webp'))
})

test('does not rewrite unrelated, malformed, or unsupported image URLs', () => {
  assert.equal(getOwnedImageVariant(original, 500, 'https://images.renaissancegame.com'), null)
  assert.equal(getOwnedImageVariant(original.replace('images.', 'other.'), 384, 'https://images.renaissancegame.com'), null)
  assert.equal(getOwnedImageVariant('https://images.renaissancegame.com/avatar.png', 384, 'https://images.renaissancegame.com'), null)
})
