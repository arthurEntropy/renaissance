import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildAdminReport } from './adminReport.js'

const skills = ['Spirit', 'Dexterity', 'Lore']
const stats = ['Defense', 'Hope']
const plainText = text => text

test('counts skill mentions and roll combinations across both datasets, ignoring case and deleted records', () => {
    const report = buildAdminReport(
        [
            { description: 'Roll spirit vs. DEXTERITY. Roll Spirit vs Dexterity. Spiritually.' },
            { description: 'Roll Lore vs that skill; Roll Dexterity vs Defense.' },
            { isDeleted: true, description: 'Spirit Roll Spirit vs Dexterity' }
        ],
        [
            { description: 'roll dexterity vs defense; Roll Lore vs Hope. Lorekeeper.' },
            { description: null }
        ],
        skills, stats, plainText
    )
    assert.deepEqual(report.skillCounts, [
        { skill: 'Dexterity', count: 4 },
        { skill: 'Lore', count: 2 },
        { skill: 'Spirit', count: 2 }
    ])
    assert.deepEqual(report.vsCounts, [
        { pair: 'Dexterity vs Defense', count: 2 },
        { pair: 'Spirit vs Dexterity', count: 2 },
        { pair: 'Lore vs Hope', count: 1 },
        { pair: 'Lore vs that skill', count: 1 }
    ])
})

test('reports empty results when descriptions have no matches', () => {
    assert.deepEqual(buildAdminReport([{ description: 'Nothing here.' }], [], skills, stats, plainText), {
        skillCounts: [], vsCounts: []
    })
})
