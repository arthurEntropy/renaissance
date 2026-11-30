import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatChallenge, groupChallenge, selectedChallenge } from './groupChallenge.js'

test('group challenge includes each instance and treats missing scores as zero', () => {
    assert.equal(groupChallenge([{ challenge: 8 }, { challenge: 8 }, {}, null]), 16)
})

test('selection challenge counts beast quantities and excludes existing characters', () => {
    const selections = [
        { character: { id: 'wolf', challenge: 3 }, type: 'beast', quantity: 3 },
        { character: { id: 'pc', challenge: 7 }, type: 'pc', quantity: 1 },
        { character: { id: 'npc', challenge: 2 }, type: 'npc', quantity: 1 },
    ]
    assert.equal(selectedChallenge(selections, new Set(['pc'])), 11)
    assert.equal(selectedChallenge(selections, new Set()), 18)
})

test('fractional scores remain readable in group, selection and combined totals', () => {
    assert.equal(groupChallenge([{ challenge: 0.1 }, { challenge: 0.2 }]), 0.3)
    assert.equal(selectedChallenge([{ character: { challenge: 0.2 }, type: 'beast', quantity: 3 }], new Set()), 0.6)
    assert.equal(formatChallenge(0.1 + 0.2), 0.3)
})
