export function buildAdminReport(abilities, equipment, skills, stats, textFromHtml) {
    const skillLabels = new Map(skills.map(skill => [skill.toLowerCase(), skill]))
    const labels = new Map([...skills, ...stats].map(label => [label.toLowerCase(), label]))
    const skillPattern = new RegExp(`\\b(${skills.join('|')})\\b`, 'gi')
    const versusPattern = /\broll\s+([\p{L}\d]+)\s+vs\.?\s+(that\s+skill\b|[\p{L}\d]+)\b/giu
    const skillTotals = new Map()
    const versusTotals = new Map()

    for (const item of [...abilities, ...equipment]) {
        if (item.isDeleted || typeof item.description !== 'string') continue
        const text = textFromHtml(item.description)
        for (const match of text.matchAll(skillPattern)) {
            const skill = skillLabels.get(match[1].toLowerCase())
            skillTotals.set(skill, (skillTotals.get(skill) || 0) + 1)
        }

        for (const match of text.matchAll(versusPattern)) {
            const left = match[1].toLowerCase()
            const right = match[2].toLowerCase().replace(/\s+/g, ' ')
            const key = `${left} vs ${right}`
            const current = versusTotals.get(key)
            const display = value => labels.get(value) || value
            versusTotals.set(key, {
                pair: `${display(left)} vs ${display(right)}`,
                count: (current?.count || 0) + 1
            })
        }
    }

    const sortCounts = (a, b) => b.count - a.count || (a.skill || a.pair).localeCompare(b.skill || b.pair)
    return {
        skillCounts: [...skillTotals].map(([skill, count]) => ({ skill, count })).sort(sortCounts),
        vsCounts: [...versusTotals.values()].sort(sortCounts)
    }
}

function summarizeCosts(costs) {
    const known = costs.filter(cost => typeof cost === 'number' && Number.isFinite(cost))
    const total = known.reduce((sum, cost) => sum + cost, 0)
    return {
        count: costs.length,
        total,
        average: known.length ? total / known.length : null,
        missing: costs.length - known.length
    }
}

export function buildCostReports(abilities, equipment, mestieri, cultures, keeping) {
    const active = items => items.filter(item => !item.isDeleted)
    const keepingCosts = new Map(active(keeping).map(item => [item.id, item.cost]))
    const abilityCosts = []
    const equipmentCosts = []
    const activeAbilities = active(abilities)
    const activeEquipment = active(equipment)
    const xpRows = active(mestieri).map(mestiere => {
        const items = activeAbilities.filter(item => item.source === mestiere.id)
        const baseCosts = items.map(item => item.xpCost)
        const improvementCosts = items.flatMap(item => (item.improvements || [])
            .filter(improvement => !improvement.isDeleted).map(improvement => improvement.xpCost))
        abilityCosts.push(...baseCosts, ...improvementCosts)
        return {
            id: mestiere.id, name: mestiere.name,
            ...summarizeCosts([...baseCosts, ...improvementCosts]),
            abilities: summarizeCosts(baseCosts),
            improvements: summarizeCosts(improvementCosts)
        }
    })
    const keepingRows = active(cultures).map(culture => {
        const costs = activeEquipment.filter(item => item.source === culture.id)
            .map(item => keepingCosts.get(item.keeping))
        equipmentCosts.push(...costs)
        return { id: culture.id, name: culture.name, ...summarizeCosts(costs) }
    })
    const byName = (a, b) => (a.name || '').localeCompare(b.name || '')
    return {
        xp: { rows: xpRows.sort(byName), total: summarizeCosts(abilityCosts) },
        keeping: { rows: keepingRows.sort(byName), total: summarizeCosts(equipmentCosts) }
    }
}

export function sortCostRows(rows, key, direction) {
    if (!key) return rows
    return [...rows].sort((a, b) => {
        const aValue = a[key]
        const bValue = b[key]
        if (aValue == null && bValue != null) return 1
        if (bValue == null && aValue != null) return -1
        const comparison = aValue == null ? 0 : aValue - bValue
        return (direction === 'asc' ? comparison : -comparison) || (a.name || '').localeCompare(b.name || '')
    })
}
