import { ref } from 'vue'

const API_BASE_URL = import.meta.env?.VITE_API_URL || 'http://localhost:3000'
export const reloadRequired = ref(false)
let generationPromise

export function requireDataReload() {
  reloadRequired.value = true
}

export function assertDataCurrent() {
  if (reloadRequired.value) throw new Error('Reload before making changes to application data')
}

export function getDataGeneration() {
  if (!generationPromise) {
    generationPromise = fetch(`${API_BASE_URL}/data-generation`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to verify application data version')
        const data = await response.json()
        if (typeof data.generation !== 'string' || !data.generation) {
          throw new Error('Invalid application data version')
        }
        return data.generation
      })
      .catch((error) => {
        generationPromise = undefined
        throw error
      })
  }
  return generationPromise
}
