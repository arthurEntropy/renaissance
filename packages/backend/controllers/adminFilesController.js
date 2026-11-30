import { DATA_DIR } from '../utils/fileService.js'
import { createAdminFileService } from '../utils/adminFileService.js'

const files = createAdminFileService(DATA_DIR)

const handler = (action) => async (req, res) => {
  try {
    res.json(await action(req))
  } catch (err) {
    if (!err.status) console.error('Admin file operation failed:', err)
    res.status(err.status || 500).json({ error: err.status ? err.message : 'File operation failed' })
  }
}

export const listFiles = handler(req => files.list(req.query.filename, req.query.content))
export const readFile = handler(req => files.read(req.query.path))
export const createFile = handler(req => files.save(req.body.path, req.body.content, null, true))
export const updateFile = handler(req => files.save(req.body.path, req.body.content, req.body.version))
export const deleteFile = handler(async req => {
  await files.remove(req.body.path, req.body.version)
  return { message: 'File deleted' }
})
