export function getRowOffsets(rowCount, heights, estimate, gap) {
    const offsets = [0]
    for (let index = 0; index < rowCount; index++) {
        offsets.push(offsets[index] + (heights.get(index) ?? estimate) + gap)
    }
    return offsets
}

export function getVisibleRows(offsets, top, bottom, overscan, retainedRows = []) {
    const count = offsets.length - 1
    const start = Math.max(0, top - overscan)
    let low = 0
    let high = count
    while (low < high) {
        const mid = Math.floor((low + high) / 2)
        if (offsets[mid + 1] <= start) low = mid + 1
        else high = mid
    }

    const indices = new Set(retainedRows.filter(index => index !== null && index >= 0 && index < count))
    for (let index = low; index < count && offsets[index] < bottom + overscan; index++) {
        indices.add(index)
    }
    return [...indices].sort((a, b) => a - b)
}
