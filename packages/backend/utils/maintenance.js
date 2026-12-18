import { randomUUID } from 'node:crypto'
import { DATA_GENERATION_HEADER, DATA_GENERATION_STALE } from '../../../shared/constants/dataGeneration.js'

const active = new Set()
let restoring = false
let generation = randomUUID()

export const getDataGeneration = () => generation

export function requireCurrentDataGeneration(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  if (req.get(DATA_GENERATION_HEADER) === generation) return next()
  return res.status(409).json({
    code: DATA_GENERATION_STALE,
    error: 'Application data changed. Reload before making changes.',
  })
}

export function socketRequireCurrentDataGeneration(socket, next) {
  if (socket.handshake.auth?.dataGeneration === generation) return next()
  const error = new Error('Application data changed. Reload before reconnecting.')
  error.data = { code: DATA_GENERATION_STALE }
  return next(error)
}

export function trackRequests(req, res, next) {
  if (restoring) return res.status(503).json({ error: 'Data restore in progress' })
  active.add(req)
  const done = () => active.delete(req)
  res.once('finish', done)
  next()
}

export function restoreExclusively(req, disconnectSockets, action) {
  if (restoring || [...active].some((request) => request !== req)) {
    const error = new Error('Other requests are in progress; retry the restore')
    error.status = 409
    throw error
  }
  restoring = true
  try {
    disconnectSockets()
    const result = action()
    generation = randomUUID()
    return result
  } finally {
    restoring = false
  }
}
