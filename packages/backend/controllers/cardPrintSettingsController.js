import {
  CARD_PRINT_SETTINGS_ID,
  CARD_PRINT_SETTINGS_VERSION,
  normalizeCardPrintSettings,
  validateCardPrintSettings,
} from '../../../shared/types/cardPrintSettings.js'
import { getAllDataByDirectory, getDirectory, saveFile } from '../utils/fileService.js'

const SETTINGS_DIRECTORY_NAME = 'cardPrintSettings'

const readSettings = () => {
  const directory = getDirectory(SETTINGS_DIRECTORY_NAME)
  const records = getAllDataByDirectory(directory)
  const record = records.find((item) => item.id === CARD_PRINT_SETTINGS_ID)
  return normalizeCardPrintSettings(record)
}

export function getCardPrintSettings(req, res) {
  try {
    res.json(readSettings())
  } catch (error) {
    console.error('Error reading card print settings:', error)
    res.status(500).json({ error: 'Unable to read card print settings' })
  }
}

export function updateCardPrintSettings(req, res) {
  const validationError = validateCardPrintSettings(req.body)
  if (validationError) {
    return res.status(400).json({ error: validationError })
  }

  try {
    const directory = getDirectory(SETTINGS_DIRECTORY_NAME)
    const existing = readSettings()
    const settings = {
      ...normalizeCardPrintSettings(req.body),
      id: CARD_PRINT_SETTINGS_ID,
      version: CARD_PRINT_SETTINGS_VERSION,
    }
    saveFile(settings, directory, null, existing.id, { filenameBase: 'settings' })
    res.json(settings)
  } catch (error) {
    console.error('Error updating card print settings:', error)
    res.status(500).json({ error: 'Unable to update card print settings' })
  }
}

