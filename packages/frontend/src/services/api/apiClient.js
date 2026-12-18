import axios from 'axios'
import AuthService from '../auth/authService'
import { transformError } from './errors'
import { assertDataCurrent, getDataGeneration, requireDataReload } from './dataGeneration'
import { DATA_GENERATION_HEADER, DATA_GENERATION_STALE } from '@shared/constants/dataGeneration.js'

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
})

// Track active requests for cancellation
const activeRequests = new Map()
let authGeneration = 0

function getCancelToken(config) {
  const requestId = `${config.method}:${config.url}`
  if (config.cancelDuplicates) cancelRequest(config.method, config.url)
  const controller = new AbortController()
  if (!activeRequests.has(requestId)) activeRequests.set(requestId, new Set())
  activeRequests.get(requestId).add(controller)
  config.requestController = controller
  return controller
}

function cleanupRequest(config) {
  if (!config?.requestController) return
  const requestId = `${config.method}:${config.url}`
  const controllers = activeRequests.get(requestId)
  controllers?.delete(config.requestController)
  if (controllers?.size === 0) activeRequests.delete(requestId)
}

apiClient.interceptors.request.use(
  async (config) => {
    try {
      if (!['get', 'head', 'options'].includes(config.method)) assertDataCurrent()
      const generation = authGeneration
      const controller = getCancelToken(config)
      config.signal = config.signal
        ? AbortSignal.any([config.signal, controller.signal])
        : controller.signal
      const token = await AuthService.getIdToken()
      const dataGeneration = await getDataGeneration()
      if (generation !== authGeneration || config.signal.aborted) {
        throw new axios.CanceledError('Request was cancelled', config)
      }
      if (token) {
        config.headers.Authorization = `Bearer ${token}`
      }
      config.headers[DATA_GENERATION_HEADER] = dataGeneration
      return config
    } catch (error) {
      cleanupRequest(config)
      throw error
    }
  },
  (error) => {
    return Promise.reject(transformError(error))
  }
)

apiClient.interceptors.response.use(
  (response) => {
    cleanupRequest(response.config)
    return response
  },
  (error) => {
    cleanupRequest(error.config)
    if (error.response?.data?.code === DATA_GENERATION_STALE) requireDataReload()
    // Transform error into typed error class
    const transformedError = transformError(error)

    // Log errors with context (except cancellations)
    if (transformedError.type !== 'CANCELLED') {
      console.error(`API ${transformedError.type} Error:`, {
        message: transformedError.message,
        status: transformedError.statusCode,
        url: error.config?.url,
        type: transformedError.type
      })
    }

    return Promise.reject(transformedError)
  }
)

export function cancelAllRequests() {
  authGeneration++
  for (const controllers of activeRequests.values()) {
    for (const controller of controllers) controller.abort()
  }
  activeRequests.clear()
}

export function cancelRequest(method, url) {
  const requestId = `${method}:${url}`
  for (const controller of activeRequests.get(requestId) || []) controller.abort()
  activeRequests.delete(requestId)
}

export default apiClient
