import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildAdminReport, buildCostReports, sortCostRows } from './adminReport.js'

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

test('summarizes source costs, including improvements and missing values, without deleted or unrelated records', () => {
    const report = buildCostReports(
        [
            { source: 'm1', xpCost: 6, improvements: [{ xpCost: 2 }, { xpCost: 4 }] },
            { source: 'm1', xpCost: null },
            { source: 'm2', xpCost: 8, improvements: [{ xpCost: 10, isDeleted: true }] },
            { source: 'm1', xpCost: 99, isDeleted: true },
            { source: 'other', xpCost: 99 }
        ],
        [
            { source: 'c1', keeping: 'k1' }, { source: 'c1', keeping: 'k2' },
            { source: 'c2', keeping: 'missing' }, { source: 'c1', keeping: 'k2', isDeleted: true }
        ],
        [{ id: 'm1', name: 'One' }, { id: 'm2', name: 'Two' }],
        [{ id: 'c1', name: 'A' }, { id: 'c2', name: 'B' }],
        [{ id: 'k1', cost: 2 }, { id: 'k2', cost: 6 }]
    )
    assert.deepEqual(report.xp.rows[0], {
        id: 'm1', name: 'One', count: 4, total: 12, average: 4, missing: 1,
        abilities: { count: 2, total: 6, average: 6, missing: 1 },
        improvements: { count: 2, total: 6, average: 3, missing: 0 }
    })
    assert.deepEqual(report.xp.total, { count: 5, total: 20, average: 5, missing: 1 })
    assert.deepEqual(report.keeping.rows[0], { id: 'c1', name: 'A', count: 2, total: 8, average: 4, missing: 0 })
    assert.deepEqual(report.keeping.rows[1], { id: 'c2', name: 'B', count: 1, total: 0, average: null, missing: 1 })
    assert.deepEqual(report.keeping.total, { count: 3, total: 8, average: 4, missing: 1 })
})

test('sorts overall cost values in either direction, leaving missing averages last', () => {
    const rows = [
        { name: 'Zulu', count: 2, total: 10, average: 5, abilities: { count: 9 } },
        { name: 'Alpha', count: 2, total: 4, average: 2, abilities: { count: 1 } },
        { name: 'Empty', count: 1, total: 0, average: null }
    ]
    assert.deepEqual(sortCostRows(rows, 'count', 'asc').map(row => row.name), ['Empty', 'Alpha', 'Zulu'])
    assert.deepEqual(sortCostRows(rows, 'total', 'desc').map(row => row.name), ['Zulu', 'Alpha', 'Empty'])
    assert.deepEqual(sortCostRows(rows, 'average', 'asc').map(row => row.name), ['Alpha', 'Zulu', 'Empty'])
    assert.deepEqual(sortCostRows(rows, 'average', 'desc').map(row => row.name), ['Zulu', 'Alpha', 'Empty'])
    assert.deepEqual(rows.map(row => row.name), ['Zulu', 'Alpha', 'Empty'])
})
