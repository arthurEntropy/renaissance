import { fileURLToPath } from 'node:url'
import { DATA_DIR } from '../utils/fileService.js'
import { createR2Storage } from '../utils/r2Storage.js'
import { createImageCleanupService } from '../services/imageCleanupService.js'

const sourceDirs = [
  fileURLToPath(new URL('../../frontend/src', import.meta.url)),
  fileURLToPath(new URL('../../frontend/public', import.meta.url)),
  fileURLToPath(new URL('../../../shared', import.meta.url)),
  fileURLToPath(new URL('../controllers', import.meta.url)),
  fileURLToPath(new URL('../services', import.meta.url)),
  fileURLToPath(new URL('../utils', import.meta.url)),
]

function service() {
  if (process.env.R2_IMAGE_CLEANUP_ENABLED !== 'true') {
    throw Object.assign(new Error('Image cleanup is disabled. Enable it only on the authoritative production server.'), { status: 403 })
  }
  return createImageCleanupService({ ...createR2Storage(), dataDir: DATA_DIR, sourceDirs })
}

export async function scanUnusedImages(req, res) {
  try {
    const result = await service().scan()
    res.json({
      images: result.images.map(({ keys, ...image }) => image),
      skippedObjects: result.skippedObjects,
    })
  } catch (error) {
    console.error('Error scanning unused images:', error)
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Failed to scan unused images' })
  }
}

export async function deleteUnusedImages(req, res) {
  try {
    res.json(await service().remove(req.body?.ids))
  } catch (error) {
    console.error('Error deleting unused images:', error)
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Failed to delete unused images' })
  }
}
