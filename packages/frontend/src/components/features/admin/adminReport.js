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
