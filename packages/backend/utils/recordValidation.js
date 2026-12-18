const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
export const isRecordId = (id) =>
  (typeof id === 'string' && id.trim().length > 0) || (Number.isSafeInteger(id) && id > 0)

export function isValidCharacterRecord(character) {
  if (!isObject(character)) return false
  if (character.name !== undefined && (typeof character.name !== 'string' || !character.name.trim())) return false
  if (character.revision !== undefined && (!Number.isSafeInteger(character.revision) || character.revision < 0)) return false
  if (character.equipment !== undefined && (!Array.isArray(character.equipment) || character.equipment.length > 10000 ||
      character.equipment.some((entry) => !isObject(entry) || !isRecordId(entry.id) ||
        (entry.quantity !== undefined && (!Number.isSafeInteger(entry.quantity) || entry.quantity < 1))))) return false
  return true
}
