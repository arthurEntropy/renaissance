import test from 'node:test'
import assert from 'node:assert/strict'
import { getRowOffsets, getVisibleRows } from './virtualArtRows.js'

test('virtual rows account for measured heights and preserve the focused row', () => {
    const offsets = getRowOffsets(6, new Map([[1, 200], [4, 50]]), 100, 10)
    assert.deepEqual(offsets, [0, 110, 320, 430, 540, 600, 710])
    assert.deepEqual(getVisibleRows(offsets, 330, 500, 20, [0, 0]), [0, 1, 2, 3])
    assert.deepEqual(getVisibleRows(offsets, 1000, 1200, 20, [4]), [4])
})

test('large collections render only rows near the viewport', () => {
    const offsets = getRowOffsets(1000, new Map(), 100, 10)
    assert.deepEqual(getVisibleRows(offsets, 55000, 55500, 220), [498, 499, 500, 501, 502, 503, 504, 505, 506])
    assert.deepEqual(getVisibleRows([0], 0, 500, 100), [])
})
