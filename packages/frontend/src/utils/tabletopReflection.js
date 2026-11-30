export const MIN_REFLECTION_EXTENT = 5
export const MAX_REFLECTION_EXTENT = 50
export const DEFAULT_REFLECTION_EXTENT = 25

export function clampReflectionExtent(extent) {
  return Math.min(MAX_REFLECTION_EXTENT, Math.max(MIN_REFLECTION_EXTENT, extent ?? DEFAULT_REFLECTION_EXTENT))
}

export function reflectionMask(direction, extent, axis) {
  if (!direction) return 'none'
  const side = axis === 'x' ? 'right' : 'bottom'
  return direction < 0
    ? `linear-gradient(to ${side}, transparent ${100 - extent}%, black 100%)`
    : `linear-gradient(to ${side}, black 0%, transparent ${extent}%)`
}
