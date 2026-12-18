import { ref } from 'vue'

export function useSingleEntityStore(service, entityName, fetchMethod = 'getCurrentProfile', updateMethod = 'updateCurrentProfile') {
  // State
  const entity = ref(null)
  const isLoading = ref(false)
  const error = ref(null)
  let generation = 0

  const reset = () => {
    generation++
    entity.value = null
    isLoading.value = false
    error.value = null
  }
  
  // Actions
  const fetch = async () => {
    const requestGeneration = generation
    isLoading.value = true
    error.value = null
    try {
      const result = await service[fetchMethod]()
      if (requestGeneration === generation) entity.value = result
    } catch (err) {
      console.error(`Error fetching ${entityName}:`, err)
      if (requestGeneration === generation) error.value = err.message
      throw err
    } finally {
      if (requestGeneration === generation) isLoading.value = false
    }
  }
  
  const update = async (updates) => {
    const requestGeneration = generation
    try {
      const result = await service[updateMethod](updates)
      if (requestGeneration !== generation) throw new Error('Account changed while updating profile')
      entity.value = result
      return result
    } catch (err) {
      console.error(`Error updating ${entityName}:`, err)
      if (requestGeneration === generation) error.value = err.message
      throw err
    }
  }
  
  return {
    entity,
    isLoading,
    error,
    fetch,
    reset,
    update,
  }
}
