import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { normalizeCardPrintSettings } from '@shared/types'
import CardPrintSettingsService from '@/services/entities/cardPrintSettingsService'

export const useCardPrintSettingsStore = defineStore('cardPrintSettings', () => {
  const savedSettings = ref(normalizeCardPrintSettings())
  const draftSettings = ref(normalizeCardPrintSettings())
  const isLoading = ref(false)
  const isSaving = ref(false)
  const error = ref(null)
  const hasLoaded = ref(false)
  const undoStack = ref([])
  const redoStack = ref([])
  let lastCommittedSettings = JSON.stringify(savedSettings.value)
  let historyTimer = null
  let applyingHistory = false
  let loadPromise = null

  const isDirty = computed(() =>
    JSON.stringify(draftSettings.value) !== JSON.stringify(savedSettings.value),
  )
  const canUndo = computed(() => undoStack.value.length > 0)
  const canRedo = computed(() => redoStack.value.length > 0)

  const stopHistoryTimer = () => {
    clearTimeout(historyTimer)
    historyTimer = null
  }

  const commitHistory = () => {
    stopHistoryTimer()
    const current = JSON.stringify(draftSettings.value)
    if (current === lastCommittedSettings) return
    undoStack.value = [...undoStack.value, JSON.parse(lastCommittedSettings)].slice(-50)
    redoStack.value = []
    lastCommittedSettings = current
  }

  watch(draftSettings, () => {
    if (applyingHistory) return
    stopHistoryTimer()
    historyTimer = setTimeout(commitHistory, 300)
  }, { deep: true, flush: 'sync' })

  const replaceDraft = (settings) => {
    stopHistoryTimer()
    applyingHistory = true
    draftSettings.value = { ...settings }
    lastCommittedSettings = JSON.stringify(draftSettings.value)
    applyingHistory = false
  }

  async function fetch() {
    isLoading.value = true
    error.value = null
    try {
      const settings = normalizeCardPrintSettings(await CardPrintSettingsService.get())
      savedSettings.value = settings
      hasLoaded.value = true
      replaceDraft(settings)
      undoStack.value = []
      redoStack.value = []
      return settings
    } catch (fetchError) {
      error.value = fetchError.message
      throw fetchError
    } finally {
      isLoading.value = false
    }
  }

  async function ensureLoaded() {
    if (hasLoaded.value || isLoading.value) {
      return loadPromise || savedSettings.value
    }
    loadPromise = fetch()
    try {
      return await loadPromise
    } finally {
      loadPromise = null
    }
  }

  async function save() {
    isSaving.value = true
    error.value = null
    try {
      const settings = normalizeCardPrintSettings(
        await CardPrintSettingsService.update(draftSettings.value),
      )
      savedSettings.value = settings
      hasLoaded.value = true
      replaceDraft(settings)
      undoStack.value = []
      redoStack.value = []
      return settings
    } catch (saveError) {
      error.value = saveError.message
      throw saveError
    } finally {
      isSaving.value = false
    }
  }

  function resetDraft() {
    replaceDraft(savedSettings.value)
    undoStack.value = []
    redoStack.value = []
  }

  function resetToDefaults() {
    replaceDraft(normalizeCardPrintSettings())
    undoStack.value = []
    redoStack.value = []
  }

  function undo() {
    commitHistory()
    const previous = undoStack.value.at(-1)
    if (!previous) return
    const current = { ...draftSettings.value }
    undoStack.value = undoStack.value.slice(0, -1)
    redoStack.value = [...redoStack.value, current]
    replaceDraft(previous)
  }

  function redo() {
    commitHistory()
    const next = redoStack.value.at(-1)
    if (!next) return
    const current = { ...draftSettings.value }
    redoStack.value = redoStack.value.slice(0, -1)
    undoStack.value = [...undoStack.value, current]
    replaceDraft(next)
  }

  return {
    savedSettings,
    draftSettings,
    isLoading,
    isSaving,
    error,
    hasLoaded,
    isDirty,
    canUndo,
    canRedo,
    fetch,
    ensureLoaded,
    save,
    resetDraft,
    resetToDefaults,
    undo,
    redo,
  }
})
