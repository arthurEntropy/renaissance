import {
  getDirectory,
  getAllDataByDirectory,
  getAllCharacterData,
  getCharacterRecordById,
  saveCharacterFile,
  deleteCharacterById,
  getAllConceptData,
  getConceptRecordById,
  saveConceptFile,
  deleteConceptById,
  saveFile,
  deleteFileById,
  transferCharacterFiles,
} from '../utils/fileService.js'
import { USER_ROLE } from '../../../shared/constants/userConstants.js'
import { CAMPAIGN_MEMBER_STATUS } from '../../../shared/constants/campaignConstants.js'
import { CHARACTER_REVISION_CONFLICT } from '../../../shared/constants/characterRevision.js'
import { isValidCharacterRecord } from '../utils/recordValidation.js'

const characterRevision = (character) => character.revision ?? 0
const validRevision = (revision) => Number.isSafeInteger(revision) && revision >= 0 && revision < Number.MAX_SAFE_INTEGER
const rejectStaleCharacter = (res) => res.status(409).json({
  code: CHARACTER_REVISION_CONFLICT,
  error: 'Character changed; reload the latest version',
})

// These are generic CRUD operations for all data entities.
// They are designed to be used with the routes defined in server.js.
// The routes are created dynamically based on the entity names in the "data" directory.

const getUserCampaignIds = (userId) => {
  try {
    const campaignsDir = getDirectory('campaigns')
    const allCampaigns = getAllDataByDirectory(campaignsDir).filter((c) => !c.isDeleted)
    return allCampaigns
      .filter((c) => c.members?.some((m) => m.userId === userId && m.status === CAMPAIGN_MEMBER_STATUS.ACCEPTED))
      .map((c) => c.id)
  } catch {
    return []
  }
}

const getAllEntities = (entity) => (req, res) => {
  try {
    const allEntities = entity === 'characters'
      ? getAllCharacterData()
      : entity === 'concepts'
      ? getAllConceptData()
      : getAllDataByDirectory(getDirectory(entity))
    let filteredEntities = allEntities.filter((e) => !e.isDeleted)
    
    // For characters, filter by ownership unless user is admin
    if (entity === 'characters') {
      if (!req.user) {
        // Unauthenticated visitors: return only public preview characters
        filteredEntities = filteredEntities.filter(character => character.isPublicPreview)
      } else if (req.user.role !== USER_ROLE.ADMIN) {
        // Include characters owned by this user, beast templates (public game content),
        // campaign characters (NPCs/beasts) from campaigns they belong to, and
        // player characters belonging to fellow campaign members.
        const campaignsDir = getDirectory('campaigns')
        const userCampaigns = getAllDataByDirectory(campaignsDir)
          .filter((c) => !c.isDeleted && c.members?.some((m) => m.userId === req.user.uid && m.status === CAMPAIGN_MEMBER_STATUS.ACCEPTED))
        const memberCampaignIds = userCampaigns.map((c) => c.id)
        const campaignPcIds = new Set(
          userCampaigns.flatMap((c) => (c.members || []).flatMap((m) => m.characterIds || []))
        )
        filteredEntities = filteredEntities.filter(character =>
          character.characterType === 'beast' ||
          character.ownerId === req.user.uid ||
          campaignPcIds.has(character.id) ||
          (character.campaignId && memberCampaignIds.includes(character.campaignId) && character.characterType !== 'playerCharacter')
        )
      }
    }
    
    res.json(filteredEntities)
  } catch (err) {
    console.error(`Error reading ${entity} directory:`, err)
    res.status(500).json({ error: `Error reading ${entity} directory` })
  }
}

const createEntity = (entity) => (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
        (entity === 'characters' && !isValidCharacterRecord(req.body))) {
      return res.status(400).json({ error: 'Invalid record' })
    }
    const directory = entity === 'characters' || entity === 'concepts' ? null : getDirectory(entity)

    // For characters, add owner information
    if (entity === 'characters' && req.user) {
      req.body.ownerId = req.user.uid
      req.body.createdAt = new Date().toISOString()
      req.body.revision = 0
    }

    if (entity === 'characters') {
      saveCharacterFile(req.body)
    } else if (entity === 'concepts') {
      saveConceptFile(req.body)
    } else {
      saveFile(req.body, directory)
    }
    
    // Return the full saved entity (saveFile modifies req.body with id, timestamps, etc.)
    res.status(201).json(req.body)
  } catch (error) {
    console.error(`Error creating new record in ${entity}:`, error)
    res.status(500).json({ error: `Error creating new record in ${entity}` })
  }
}

const updateEntity = (entity) => (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
        req.body.id == null || String(req.body.id) !== req.params.id) {
      return res.status(400).json({ error: 'Body ID must match the URL ID' })
    }
    if (entity === 'characters' && !isValidCharacterRecord(req.body)) {
      return res.status(400).json({ error: 'Invalid character record' })
    }
    const directory = entity === 'characters' || entity === 'concepts' ? null : getDirectory(entity)
    let existingEntity
    if (entity === 'characters') {
      existingEntity = getCharacterRecordById(req.body.id)
    } else if (entity === 'concepts') {
      const record = getConceptRecordById(req.body.id)
      existingEntity = record ? { character: record.concept, directory: record.directory } : null
    } else {
      existingEntity = { character: getAllDataByDirectory(directory).find((e) => e.id === req.body.id), directory }
    }

    if (!existingEntity?.character) {
      return res.status(404).json({ error: `No record found to update in ${entity}` })
    }
    
    // For characters, check ownership unless user is admin
    if (entity === 'characters' && req.user && req.user.role !== USER_ROLE.ADMIN) {
      if (existingEntity.character.ownerId !== req.user.uid) {
        return res.status(403).json({ error: 'You can only update your own characters' })
      }
    }
    
    // Preserve ownership information
    if (entity === 'characters') {
      if (!validRevision(req.body.revision)) return res.status(400).json({ error: 'A valid character revision is required' })
      if (req.body.revision !== characterRevision(existingEntity.character)) return rejectStaleCharacter(res)
      req.body.ownerId = existingEntity.character.ownerId
      req.body.updatedAt = new Date().toISOString()
      req.body.revision++
    }

    if (entity === 'characters') {
      saveCharacterFile(req.body, {
        oldName: existingEntity.character.name,
        existingId: existingEntity.character.id,
        existingDirectory: existingEntity.directory,
      })
    } else if (entity === 'concepts') {
      saveConceptFile(req.body, {
        oldName: existingEntity.character.name,
        existingId: existingEntity.character.id,
        existingDirectory: existingEntity.directory,
      })
    } else {
      saveFile(req.body, directory, existingEntity.character.name, existingEntity.character.id)
    }
    
    // Return the updated entity
    res.status(200).json(req.body)
  } catch (error) {
    console.error(`Error updating record in ${entity}:`, error)
    if (error.code === 'IMAGE_MIGRATION_CONFLICT') return res.status(409).json({ error: error.message })
    res.status(500).json({ error: `Failed to update record in ${entity}` })
  }
}

const deleteEntity = (entity) => (req, res) => {
  try {
    const directory = entity === 'characters' || entity === 'concepts' ? null : getDirectory(entity)
    let entityToDelete
    if (entity === 'characters') {
      entityToDelete = getCharacterRecordById(req.params.id)?.character
    } else if (entity === 'concepts') {
      entityToDelete = getConceptRecordById(req.params.id)?.concept
    } else {
      entityToDelete = getAllDataByDirectory(directory).find((e) => e.id === req.params.id)
    }

    if (!entityToDelete) {
      return res.status(404).json({ error: `Record not found in ${entity}` })
    }
    
    // For characters, check ownership unless user is admin
    if (entity === 'characters' && req.user && req.user.role !== USER_ROLE.ADMIN) {
      if (entityToDelete.ownerId !== req.user.uid) {
        return res.status(403).json({ error: 'You can only delete your own characters' })
      }
    }

    if (entity === 'characters') {
      deleteCharacterById(entityToDelete.id)
    } else if (entity === 'concepts') {
      deleteConceptById(entityToDelete.id)
    } else {
      deleteFileById(entityToDelete.id, directory)
    }
    res.status(200).json({ message: `Record deleted successfully in ${entity}` })
  } catch (error) {
    console.error(`Error deleting record in ${entity}:`, error)
    res.status(500).json({ error: `Failed to delete record in ${entity}` })
  }
}

const transferCharacterOwnership = (req, res) => {
  try {
    const rawId = req.params.id
    // Character ids may be numeric; coerce to match how they are stored in JSON
    const id = isNaN(Number(rawId)) ? rawId : Number(rawId)
    const { newOwnerId, revision } = req.body

    if (!newOwnerId) {
      return res.status(400).json({ error: 'newOwnerId is required' })
    }

    const record = getCharacterRecordById(id)
    if (!record?.character) {
      return res.status(404).json({ error: 'Character not found' })
    }

    if (req.user.role !== USER_ROLE.ADMIN && record.character.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'You can only transfer ownership of your own characters' })
    }
    if (!validRevision(revision)) return res.status(400).json({ error: 'A valid character revision is required' })
    if (revision !== characterRevision(record.character)) return rejectStaleCharacter(res)

    if (record.character.ownerId === newOwnerId) {
      return res.status(400).json({ error: 'Character is already owned by this user' })
    }

    const updatedCharacter = {
      ...record.character,
      ownerId: newOwnerId,
      updatedAt: new Date().toISOString(),
      revision: revision + 1,
    }

    saveCharacterFile(updatedCharacter, {
      oldName: record.character.name,
      existingId: record.character.id,
      existingDirectory: record.directory,
    })

    res.status(200).json(updatedCharacter)
  } catch (error) {
    console.error('Error transferring character ownership:', error)
    res.status(500).json({ error: 'Failed to transfer character ownership' })
  }
}

const transferEquipment = (req, res) => {
  try {
    const rawId = req.params.id
    const sourceId = isNaN(Number(rawId)) ? rawId : Number(rawId)
    const { equipmentId, recipientCharacterId, quantity, sourceRevision } = req.body

    if (!equipmentId || !recipientCharacterId || !Number.isSafeInteger(quantity) || quantity < 1) {
      return res.status(400).json({ error: 'equipmentId, recipientCharacterId, and a positive integer quantity are required' })
    }
    if (String(sourceId) === String(recipientCharacterId)) {
      return res.status(400).json({ error: 'Cannot transfer equipment to the same character' })
    }

    // Load source character
    const sourceRecord = getCharacterRecordById(sourceId)
    if (!sourceRecord?.character) {
      return res.status(404).json({ error: 'Source character not found' })
    }

    const source = sourceRecord.character

    // Check that user can edit source: must own it, or it's a non-playerCharacter in a shared campaign
    const userCampaignIds = getUserCampaignIds(req.user.uid)
    const canEditSource =
      req.user.role === USER_ROLE.ADMIN ||
      source.ownerId === req.user.uid ||
      (source.campaignId && userCampaignIds.includes(source.campaignId) &&
        !['player', 'playerCharacter'].includes(source.characterType || 'playerCharacter'))

    if (!canEditSource) {
      return res.status(403).json({ error: 'You do not have permission to transfer equipment from this character' })
    }
    if (!validRevision(sourceRevision)) return res.status(400).json({ error: 'A valid source character revision is required' })
    if (sourceRevision !== characterRevision(source)) return rejectStaleCharacter(res)

    // Find the equipment entry on the source character
    const sourceEquipment = source.equipment || []
    const sourceEntryIndex = sourceEquipment.findIndex((e) => e.id === equipmentId)
    if (sourceEntryIndex === -1) {
      return res.status(404).json({ error: 'Equipment not found on source character' })
    }

    const sourceEntry = sourceEquipment[sourceEntryIndex]
    const sourceQuantity = sourceEntry.quantity ?? 1

    if (!Number.isSafeInteger(sourceQuantity) || sourceQuantity < 1) {
      return res.status(400).json({ error: 'Source equipment quantity is invalid' })
    }
    if (quantity > sourceQuantity) {
      return res.status(400).json({ error: 'Transfer quantity exceeds available quantity' })
    }

    // Load recipient character
    const recipientRecord = getCharacterRecordById(recipientCharacterId)
    if (!recipientRecord?.character) {
      return res.status(404).json({ error: 'Recipient character not found' })
    }

    const recipient = recipientRecord.character
    if (!validRevision(characterRevision(recipient))) {
      return res.status(409).json({ error: 'Recipient character revision is invalid' })
    }

    // Check that recipient is accessible: user owns it or it's in a shared campaign
    const canAccessRecipient =
      req.user.role === USER_ROLE.ADMIN ||
      recipient.ownerId === req.user.uid ||
      (recipient.campaignId && userCampaignIds.includes(recipient.campaignId))

    if (!canAccessRecipient) {
      return res.status(403).json({ error: 'You do not have permission to transfer equipment to this character' })
    }

    // Build updated source equipment list
    let updatedSourceEquipment
    if (quantity >= sourceQuantity) {
      // Full transfer — remove the entry entirely
      updatedSourceEquipment = sourceEquipment.filter((_, i) => i !== sourceEntryIndex)
    } else {
      // Partial transfer — reduce quantity
      updatedSourceEquipment = sourceEquipment.map((e, i) =>
        i === sourceEntryIndex ? { ...e, quantity: sourceQuantity - quantity } : e
      )
    }

    // Build updated recipient equipment list — merge with existing entry if present
    const recipientEquipment = recipient.equipment || []
    const existingRecipientIndex = recipientEquipment.findIndex((e) => e.id === equipmentId)
    let updatedRecipientEquipment
    if (existingRecipientIndex !== -1) {
      const existingQty = recipientEquipment[existingRecipientIndex].quantity ?? 1
      if (!Number.isSafeInteger(existingQty) || existingQty < 1 || !Number.isSafeInteger(existingQty + quantity)) {
        return res.status(400).json({ error: 'Recipient equipment quantity is invalid' })
      }
      updatedRecipientEquipment = recipientEquipment.map((e, i) =>
        i === existingRecipientIndex ? { ...e, quantity: existingQty + quantity } : e
      )
    } else {
      // Add as a new entry, copying UI fields from the source entry
      const newEntry = {
        ...sourceEntry,
        quantity,
        isCarried: true,
      }
      updatedRecipientEquipment = [...recipientEquipment, newEntry]
    }

    const now = new Date().toISOString()

    const updatedSource = { ...source, equipment: updatedSourceEquipment, lastModified: now, revision: sourceRevision + 1 }
    const updatedRecipient = { ...recipient, equipment: updatedRecipientEquipment, lastModified: now, revision: characterRevision(recipient) + 1 }

    transferCharacterFiles(updatedSource, sourceRecord.directory, updatedRecipient, recipientRecord.directory)

    res.status(200).json({ source: updatedSource, recipient: updatedRecipient })
  } catch (error) {
    console.error('Error transferring equipment:', error)
    res.status(500).json({ error: 'Failed to transfer equipment' })
  }
}

export {
  getAllEntities,
  createEntity,
  updateEntity,
  deleteEntity,
  transferCharacterOwnership,
  transferEquipment,
}
