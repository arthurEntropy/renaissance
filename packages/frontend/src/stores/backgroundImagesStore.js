import { defineStore } from 'pinia'
import { computed } from 'vue'
import { useCrudEntityStore } from './composables/useBaseEntityStore'
import BackgroundImageService from '@/services/entities/backgroundImageService'

export const useBackgroundImagesStore = defineStore('backgroundImages', () => {
  const base = useCrudEntityStore(BackgroundImageService, 'background images')
  const items = computed(() => [...base.items.value].sort((a, b) => (a.index ?? 999) - (b.index ?? 999)))
  return { items, error: base.error, fetch: base.fetch, create: base.create, update: base.update, remove: base.remove }
})
