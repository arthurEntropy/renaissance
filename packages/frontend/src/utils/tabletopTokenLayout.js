export function getHalfTokenOffsets(items, gridSize) {
  const counts = new Map()
  const offsets = new Map()
  for (const item of items) {
    if (item.size !== 0.5) continue
    const cell = `${item.x},${item.y}`
    const index = counts.get(cell) ?? 0
    counts.set(cell, index + 1)
    offsets.set(item.id, {
      x: (index % 2) * gridSize / 2,
      y: (Math.floor(index / 2) % 2) * gridSize / 2,
    })
  }
  return offsets
}
