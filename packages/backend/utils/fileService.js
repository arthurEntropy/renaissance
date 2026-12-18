import {
  readdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  existsSync,
  mkdirSync,
} from 'fs'
import { isAbsolute, join, resolve } from 'path'
import { fileURLToPath } from 'url'
import { v4 as uuidv4 } from 'uuid'
import { preserveImageMigration } from './imageMigrationSave.js'
import { createFileTransaction } from './fileTransaction.js'
import { createDataRestore, isInternalDataPath } from './dataRestore.js'

// Base directory for all data entities (cultures, characters, etc.)
const DEFAULT_DATA_DIR = fileURLToPath(new URL('../../../data', import.meta.url))
const DATA_DIR = process.env.DATA_DIR
  ? (isAbsolute(process.env.DATA_DIR)
      ? process.env.DATA_DIR
      : resolve(process.cwd(), process.env.DATA_DIR))
  : DEFAULT_DATA_DIR
const fileTransaction = createFileTransaction(DATA_DIR)
fileTransaction.recover()
const dataRestore = createDataRestore(DATA_DIR)
dataRestore.recover()
const LEGACY_CHARACTERS_ENTITY = 'characters'
const CHARACTER_SPLIT_ENTITIES = Object.freeze([
  'playerCharacters',
  'npcs',
  'beasts',
  'beastInstances',
])
const CHARACTER_ENTITY_BY_TYPE = Object.freeze({
  player: 'playerCharacters',
  npc: 'npcs',
  beast: 'beasts',
  beastInstance: 'beastInstances',
})

const CONCEPT_SPLIT_ENTITIES = Object.freeze([
  'ancestries',
  'cultures',
  'mestieri',
  'worldElements',
  'beastItemThemes',
])
const CONCEPT_ENTITY_BY_TYPE = Object.freeze({
  ANCESTRY: 'ancestries',
  CULTURE: 'cultures',
  MESTIERE: 'mestieri',
  WORLD_ELEMENT: 'worldElements',
  BEAST_ITEM_THEME: 'beastItemThemes',
})

const stripDiacritics = (str) => {
  if (!str || typeof str !== 'string') return ''
  return str
    .replace(/[øØ]/g, 'o')
    .replace(/[æÆ]/g, 'ae')
    .replace(/[œŒ]/g, 'oe')
    .replace(/[ß]/g, 'ss')
    .replace(/[łŁ]/g, 'l')
    .replace(/[đĐðÐ]/g, 'd')
    .replace(/[þÞ]/g, 'th')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

const sanitizeFilename = (name) => {
  return stripDiacritics(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/gi, '_')
    .replace(/_+/g, '_')
}

const ensureImprovementIds = (abilityData) => {
  if (abilityData.improvements && Array.isArray(abilityData.improvements)) {
    abilityData.improvements.forEach((improvement) => {
      if (!improvement.id) {
        improvement.id = uuidv4()
      }
    })
  }
  return abilityData
}

const getDirectory = (entity) => join(DATA_DIR, entity)

const ensureDirectoryExists = (directory) => {
  if (!existsSync(directory)) {
    mkdirSync(directory, { recursive: true })
  }
}

const getCharacterType = (character) => {
  if (character?.characterType === 'player') return 'playerCharacter'
  return typeof character?.characterType === 'string' ? character.characterType : 'playerCharacter'
}

const getCharacterDirectoryForType = (characterType) => {
  const entity = CHARACTER_ENTITY_BY_TYPE[characterType] || CHARACTER_ENTITY_BY_TYPE.player
  const directory = getDirectory(entity)
  ensureDirectoryExists(directory)
  return directory
}

const getCharacterDirectories = (options = {}) => {
  const includeLegacy = options.includeLegacy ?? true
  const splitDirs = CHARACTER_SPLIT_ENTITIES
    .map((entity) => getDirectory(entity))
    .filter((directory) => existsSync(directory))

  if (!includeLegacy) {
    return splitDirs
  }

  const legacyDir = getDirectory(LEGACY_CHARACTERS_ENTITY)
  return existsSync(legacyDir) ? [...splitDirs, legacyDir] : splitDirs
}

const getAllCharacterData = () => {
  const directories = getCharacterDirectories({ includeLegacy: true })
  const byId = new Map()

  directories.forEach((directory) => {
    const entries = getAllDataByDirectory(directory)
    entries.forEach((character) => {
      if (!character?.id || !byId.has(character.id)) {
        byId.set(character?.id, character)
      }
    })
  })

  return Array.from(byId.values())
}

const getCharacterRecordById = (id) => {
  const directories = getCharacterDirectories({ includeLegacy: true })

  for (const directory of directories) {
    const entries = getAllDataByDirectory(directory)
    const character = entries.find((entry) => entry.id === id)
    if (character) {
      return { character, directory }
    }
  }

  return null
}

const getEntityNames = () => {
  try {
    return readdirSync(DATA_DIR, { withFileTypes: true })
      .filter((directoryEntry) => directoryEntry.isDirectory() && !isInternalDataPath(directoryEntry.name))
      .map((directoryEntry) => directoryEntry.name)
  } catch (err) {
    console.error('Error reading entity names from data directory:', err)
    throw new Error('Failed to retrieve entity names.')
  }
}

const getAllDataByDirectory = (directory) => {
  try {
    fileTransaction.assertAvailable()
    dataRestore.assertAvailable()
    if (!existsSync(directory)) return []
    const files = readdirSync(directory)
    return files
      .filter((file) => file.endsWith('.json'))
      .map((file) => {
        const filePath = join(directory, file)
        return JSON.parse(readFileSync(filePath, 'utf8'))
      })
  } catch (err) {
    console.error(`Error reading directory: ${directory}`, err)
    throw new Error(`Error reading directory: ${directory}`)
  }
}

const saveFile = (data, directory, oldName = null, existingId = null, options = {}) => {
  try {
    fileTransaction.assertAvailable()
    dataRestore.assertAvailable()
    const { filenameBase = null } = options

    ensureDirectoryExists(directory)

    // Generate a new ID if one doesn't exist
    const isNew = !data.id
    if (isNew) {
      data.id = uuidv4()
    }

    // Handle timestamps
    const now = new Date().toISOString()
    if (isNew && !data.createdAt) {
      data.createdAt = now
    }
    // Always update lastModified
    data.lastModified = now

    // Special handling for abilities and equipment: ensure improvements have IDs
    if (directory.endsWith('abilities') || directory.endsWith('equipment')) {
      data = ensureImprovementIds(data)
    }

    // For entities without usable names, use ID unless a filename override is provided.
    const useName = typeof data.name === 'string'
      ? data.name.trim().length > 0
      : data.name !== undefined && data.name !== null
    let baseFilename = filenameBase || (useName ? sanitizeFilename(data.name) : data.id)
    let filename = baseFilename + '.json'
    let filePath = join(directory, filename)

    const files = readdirSync(directory).filter((f) => f.endsWith('.json'))

    // If updating an existing entity, find and remove the old file first
    let oldFilePath = null
    if (!isNew && existingId) {
      // Find the existing file by ID
      const matchingFiles = []
      for (const file of files) {
        const existingFilePath = join(directory, file)
        try {
          const existingData = JSON.parse(readFileSync(existingFilePath, 'utf8'))
          if (existingData.id === existingId) {
            matchingFiles.push({ file, path: existingFilePath, name: existingData.name })
          }
        } catch (err) {
          // Skip files that can't be parsed
          console.warn(`Could not parse file ${file}:`, err.message)
        }
      }
      
      // Warn if multiple files have the same ID (data corruption)
      if (matchingFiles.length > 1) {
        console.error(`WARNING: Found ${matchingFiles.length} files with ID ${existingId}:`)
        matchingFiles.forEach(f => console.error(`  - ${f.file} (name: "${f.name}")`))
      }
      
      // Use the first matching file, or if oldName provided, prefer file with matching name
      if (matchingFiles.length > 0) {
        let targetFile = matchingFiles[0]
        if (oldName) {
          const nameMatch = matchingFiles.find(f => f.name === oldName)
          if (nameMatch) {
            targetFile = nameMatch
          }
        }
        oldFilePath = targetFile.path
      }
    }

    // Check for filename conflicts (different id, same name)
    let suffix = 1
    while (files.includes(filename)) {
      const existingData = JSON.parse(readFileSync(join(directory, filename), 'utf8'))
      if (existingData.id !== data.id) {
        filename = `${baseFilename}_${suffix}.json`
        filePath = join(directory, filename)
        suffix++
      } else {
        break // Same id, safe to overwrite
      }
    }

    // If old name exists and differs, handle renaming with conflict resolution
    if (oldName && oldName !== data.name && useName && oldFilePath) {
      // We have an old file to rename
      // Handle renaming conflicts (ensure target filename isn't another entity)
      let renameSuffix = 1
      while (files.includes(filename)) {
        const existingDataAtTarget = JSON.parse(readFileSync(join(directory, filename), 'utf8'))
        if (existingDataAtTarget.id !== data.id) {
          filename = `${baseFilename}_${renameSuffix}.json`
          filePath = join(directory, filename)
          renameSuffix++
        } else {
          break
        }
      }
    }

    const previousPath = oldFilePath || (existsSync(filePath) ? filePath : null)
    if (previousPath) {
      const previous = JSON.parse(readFileSync(previousPath, 'utf8'))
      if (previous.id === data.id) preserveImageMigration(data, previous)
    }

    // Atomic write using temporary file
    const tempPath = join(directory, `.${filename}.tmp-${uuidv4()}`)
    writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8')
    renameSync(tempPath, filePath)

    // Remove the old file if it exists and is different from the new file
    if (oldFilePath && oldFilePath !== filePath && existsSync(oldFilePath)) {
      // Additional safety: verify the file still has the same ID before deleting
      try {
        const fileToDelete = JSON.parse(readFileSync(oldFilePath, 'utf8'))
        if (fileToDelete.id === data.id) {
          console.log(`Removing old file: ${oldFilePath} (replacing with ${filePath})`)
          unlinkSync(oldFilePath)
        } else {
          console.error(`SAFETY CHECK FAILED: File ${oldFilePath} has ID ${fileToDelete.id}, expected ${data.id}. Not deleting.`)
        }
      } catch (err) {
        console.error(`Error verifying file before deletion: ${err.message}`)
      }
    }
  } catch (error) {
    console.error(`Error saving file: ${error.message}`)
    if (error.code === 'IMAGE_MIGRATION_CONFLICT') throw error
    throw new Error(`Error saving file: ${error.message}`)
  }
}

const deleteFile = (name, directory) => {
  try {
    fileTransaction.assertAvailable()
    dataRestore.assertAvailable()
    const filename = sanitizeFilename(name) + '.json'
    const filePath = join(directory, filename)
    unlinkSync(filePath)
  } catch (error) {
    console.error(`Error deleting file: ${error.message}`)
    throw new Error(`Error deleting file: ${error.message}`)
  }
}

const deleteFileById = (id, directory) => {
  try {
    fileTransaction.assertAvailable()
    dataRestore.assertAvailable()
    const files = readdirSync(directory).filter((file) => file.endsWith('.json'))
    let targetPath = null

    for (const file of files) {
      const filePath = join(directory, file)
      try {
        const data = JSON.parse(readFileSync(filePath, 'utf8'))
        if (data?.id === id) {
          targetPath = filePath
          break
        }
      } catch (err) {
        console.warn(`Could not parse file ${file}:`, err.message)
      }
    }

    if (!targetPath) {
      throw new Error(`No file found with id ${id}`)
    }

    unlinkSync(targetPath)
  } catch (error) {
    console.error(`Error deleting file by id: ${error.message}`)
    throw new Error(`Error deleting file by id: ${error.message}`)
  }
}

const transferCharacterFiles = (source, sourceDirectory, recipient, recipientDirectory) => {
  const findPath = (directory, id) => {
    const matches = readdirSync(directory)
      .filter((file) => file.endsWith('.json'))
      .filter((file) => JSON.parse(readFileSync(join(directory, file), 'utf8')).id === id)
    if (matches.length !== 1) throw new Error(`Expected exactly one character record for ID ${id}`)
    return join(directory, matches[0])
  }
  fileTransaction.commit([
    { path: findPath(sourceDirectory, source.id), data: source },
    { path: findPath(recipientDirectory, recipient.id), data: recipient },
  ])
}

const saveCharacterFile = (character, options = {}) => {
  const { oldName = null, existingId = null, existingDirectory = null, filenameBase = null } = options
  const targetDirectory = getCharacterDirectoryForType(getCharacterType(character))

  if (existingId && existingDirectory && existingDirectory !== targetDirectory) {
    preserveImageMigration(character, getAllDataByDirectory(existingDirectory).find(item => item.id === existingId))
  }
  saveFile(character, targetDirectory, oldName, existingId, { filenameBase })

  if (existingId && existingDirectory && existingDirectory !== targetDirectory) {
    deleteFileById(existingId, existingDirectory)
  }

  return targetDirectory
}

const deleteCharacterById = (id) => {
  const existing = getCharacterRecordById(id)
  if (!existing) {
    throw new Error(`No character found with id ${id}`)
  }

  deleteFileById(id, existing.directory)
}

const getConceptType = (concept) => {
  return typeof concept?.conceptType === 'string' ? concept.conceptType : null
}

const getConceptDirectoryForType = (conceptType) => {
  const entity = CONCEPT_ENTITY_BY_TYPE[conceptType] || 'ancestries'
  const directory = getDirectory(entity)
  ensureDirectoryExists(directory)
  return directory
}

const getConceptDirectories = () => {
  return CONCEPT_SPLIT_ENTITIES
    .map((entity) => getDirectory(entity))
    .filter((directory) => existsSync(directory))
}

const getAllConceptData = () => {
  const directories = getConceptDirectories()
  const byId = new Map()

  directories.forEach((directory) => {
    const entries = getAllDataByDirectory(directory)
    entries.forEach((concept) => {
      if (!concept?.id || !byId.has(concept.id)) {
        byId.set(concept?.id, concept)
      }
    })
  })

  return Array.from(byId.values())
}

const getConceptRecordById = (id) => {
  const directories = getConceptDirectories()

  for (const directory of directories) {
    const entries = getAllDataByDirectory(directory)
    const concept = entries.find((entry) => entry.id === id)
    if (concept) {
      return { concept, directory }
    }
  }

  return null
}

const saveConceptFile = (concept, options = {}) => {
  const { oldName = null, existingId = null, existingDirectory = null, filenameBase = null } = options
  const targetDirectory = getConceptDirectoryForType(getConceptType(concept))

  if (existingId && existingDirectory && existingDirectory !== targetDirectory) {
    preserveImageMigration(concept, getAllDataByDirectory(existingDirectory).find(item => item.id === existingId))
  }
  saveFile(concept, targetDirectory, oldName, existingId, { filenameBase })

  if (existingId && existingDirectory && existingDirectory !== targetDirectory) {
    deleteFileById(existingId, existingDirectory)
  }

  return targetDirectory
}

const deleteConceptById = (id) => {
  const existing = getConceptRecordById(id)
  if (!existing) {
    throw new Error(`No concept found with id ${id}`)
  }

  deleteFileById(id, existing.directory)
}

export {
  DATA_DIR,
  sanitizeFilename,
  getDirectory,
  getEntityNames,
  CHARACTER_SPLIT_ENTITIES,
  CONCEPT_SPLIT_ENTITIES,
  getAllDataByDirectory,
  getCharacterDirectoryForType,
  getCharacterDirectories,
  getAllCharacterData,
  getCharacterRecordById,
  getConceptDirectories,
  getAllConceptData,
  getConceptRecordById,
  saveFile,
  saveCharacterFile,
  saveConceptFile,
  deleteFile,
  deleteFileById,
  deleteCharacterById,
  deleteConceptById,
  transferCharacterFiles,
  fileTransaction,
  dataRestore,
}
