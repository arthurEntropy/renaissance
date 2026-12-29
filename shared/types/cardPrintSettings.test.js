import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createDefaultCardPrintSettings,
  normalizeCardPrintFontSize,
  normalizeCardPrintFontSizes,
  normalizeCardPrintSettings,
  validateCardPrintSettings,
} from './cardPrintSettings.js'

test('default card print settings are valid', () => {
  assert.equal(validateCardPrintSettings(createDefaultCardPrintSettings()), null)
})

test('normalization clamps numeric settings', () => {
  const settings = normalizeCardPrintSettings({
    contentPadding: 100,
    headerVerticalPadding: -100,
    improvementBadgeOffset: 99,
  })

  assert.equal(settings.contentPadding, 64)
  assert.equal(settings.headerVerticalPadding, -24)
  assert.equal(settings.improvementBadgeOffset, 24)
})

test('validation rejects invalid settings', () => {
  const invalid = createDefaultCardPrintSettings()
  invalid.headerVerticalPadding = -25
  assert.match(validateCardPrintSettings(invalid), /headerVerticalPadding/)

  invalid.headerVerticalPadding = 0
  invalid.paragraphSpacing = -1
  assert.match(validateCardPrintSettings(invalid), /paragraphSpacing/)
})

test('print font sizes are finite, bounded, and aligned to the input step', () => {
  assert.equal(normalizeCardPrintFontSize(-10), 8)
  assert.equal(normalizeCardPrintFontSize(100), 18)
  assert.equal(normalizeCardPrintFontSize(11.24), 11)
  assert.equal(normalizeCardPrintFontSize(11.26), 11.5)
  assert.deepEqual(normalizeCardPrintFontSizes([9, Number.NaN], 14), [9, 14])
  assert.deepEqual(normalizeCardPrintFontSizes(null, 12.5), [12.5])
})
