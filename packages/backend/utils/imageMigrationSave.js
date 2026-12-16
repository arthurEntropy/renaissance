function containsValue(value, needle, root = true) {
  if (typeof value === 'string') return value.includes(needle)
  if (Array.isArray(value)) return value.some(item => containsValue(item, needle, false))
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([key, item]) =>
      (!root || key !== 'imageMigration') && containsValue(item, needle, false))
  }
  return false
}

export function preserveImageMigration(data, existing) {
  const migration = existing?.imageMigration
  if (!migration) return
  if (!Array.isArray(migration.images)) throw new Error('Invalid stored imageMigration metadata')
  for (const image of migration.images) {
    if (image.migrated && typeof image.originalUrl === 'string' && containsValue(data, image.originalUrl)) {
      const error = new Error('This record contains an outdated image URL. Refresh it before saving.')
      error.code = 'IMAGE_MIGRATION_CONFLICT'
      throw error
    }
  }
  data.imageMigration = migration
}
