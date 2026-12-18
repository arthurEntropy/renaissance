export function isValidTabletopUpdate(body) {
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
  for (const field of ['items', 'radiusAreas', 'combatGroups']) {
    if (body[field] !== undefined &&
        (!Array.isArray(body[field]) || body[field].length > 10000 || !body[field].every(isObject))) return false
  }
  if (body.items) {
    const ids = new Set()
    for (const item of body.items) {
      if (typeof item.id !== 'string' || !item.id || ids.has(item.id) ||
          !Number.isFinite(item.x) || !Number.isFinite(item.y)) return false
      ids.add(item.id)
    }
  }
  if (body.radiusAreas && body.radiusAreas.some((area) =>
    typeof area.id !== 'string' || !area.id ||
    !Number.isFinite(area.originX) || !Number.isFinite(area.originY) ||
    !Number.isFinite(area.radiusFeet) || area.radiusFeet < 0)) return false
  if (body.combatGroups && body.combatGroups.some((group) =>
    typeof group.id !== 'string' || !group.id || typeof group.name !== 'string' ||
    !Array.isArray(group.combatants) || group.combatants.length > 10000 ||
    group.combatants.some((combatant) => !isObject(combatant) ||
      typeof combatant.id !== 'string' || !combatant.id ||
      !['pc', 'npc', 'beast'].includes(combatant.type) ||
      !['string', 'number'].includes(typeof combatant.characterId) || !combatant.characterId))) return false
  if (body.transform !== undefined && (!isObject(body.transform) ||
      !Number.isFinite(body.transform.x) || !Number.isFinite(body.transform.y) ||
      !Number.isFinite(body.transform.scale) || body.transform.scale <= 0)) return false
  for (const field of ['gridSize', 'mapScale', 'pixelsPerMile', 'characterTokenSize', 'cultureTokenSize']) {
    if (body[field] !== undefined && (!Number.isFinite(body[field]) || body[field] <= 0)) return false
  }
  if (body.gridOpacity !== undefined && (!Number.isFinite(body.gridOpacity) || body.gridOpacity < 0 || body.gridOpacity > 1)) return false
  for (const field of ['showPaths', 'isInitiativeActive', 'rollLogExpanded', 'cultureTokensLocked', 'isWorldMap']) {
    if (body[field] !== undefined && typeof body[field] !== 'boolean') return false
  }
  if (body.name !== undefined && (typeof body.name !== 'string' || !body.name.trim())) return false
  if (body.gridColor !== undefined && typeof body.gridColor !== 'string') return false
  if (body.backgroundImage !== undefined && body.backgroundImage !== null && !isObject(body.backgroundImage)) return false
  return true
}
