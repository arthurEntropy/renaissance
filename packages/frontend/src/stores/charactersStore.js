import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { useCrudEntityStore } from './composables/useBaseEntityStore'
import CharacterService from '@/services/entities/characterService'
import { useAuthStore } from './authStore'
import { useCampaignStore } from './campaignStore'
import { reloadForCharacterConflict } from '@/utils/tabletopConflict'
import { mergeCharacterAcknowledgement } from './composables/characterAcknowledgement'
import {
  isPlayerCharacter,
  isBeastTemplate,
  isBeastInstance,
} from '@/utils/characterTypeGuards'

export const useCharactersStore = defineStore('characters', () => {
  const base = useCrudEntityStore(CharacterService, 'characters')
  const authStore = useAuthStore()
  const campaignStore = useCampaignStore()

  // The last-viewed character (player, NPC, or beast). Drives the badge rail and CharacterSheet.
  const selectedCharacter = ref(null)
  const confirmedCharacters = new Map()
  const updateQueues = new Map()
  let generation = 0
  const serialize = (character) => JSON.stringify(character)

  const fetch = async () => {
    const requestGeneration = generation
    await base.fetch()
    if (requestGeneration !== generation) return
    confirmedCharacters.clear()
    for (const character of base.allItems.value) confirmedCharacters.set(character.id, serialize(character))
  }
  const create = async (entity) => {
    const requestGeneration = generation
    const created = await base.create(entity)
    if (requestGeneration === generation) confirmedCharacters.set(created.id, serialize(created))
    return created
  }

  const SELECTED_CHAR_KEY = 'characters:selectedId'

  // Persist selected character ID on change
  watch(() => selectedCharacter.value?.id, (id) => {
    try {
      if (id) localStorage.setItem(SELECTED_CHAR_KEY, id)
      else localStorage.removeItem(SELECTED_CHAR_KEY)
    } catch {
      // ignore storage errors
    }
  })

  // Rehydrate selected character once after initial characters load
  let rehydrated = false
  watch(base.items, (characters) => {
    if (rehydrated || selectedCharacter.value || !characters.length) return
    rehydrated = true
    const storedId = localStorage.getItem(SELECTED_CHAR_KEY)
    if (storedId) {
      const char = characters.find((c) => c.id === storedId)
      if (char) selectedCharacter.value = char
    }
  })

  // Actions
  const selectCharacter = (character) => {
    selectedCharacter.value = character
  }

  const deselectCharacter = () => {
    selectedCharacter.value = null
  }

  const reset = () => {
    generation++
    confirmedCharacters.clear()
    updateQueues.clear()
    base.reset()
    selectedCharacter.value = null
    rehydrated = false
    forceReadonly.value = false
  }

  // Computed properties
  const filteredCharacters = computed(() => {
    const uid = authStore.user?.uid
    if (!uid) {
      // Unauthenticated visitors: show only public preview characters
      return base.items.value.filter((character) => character.isPublicPreview)
    }
    return base.items.value.filter((character) =>
      isPlayerCharacter(character) && character.ownerId === uid
    )
  })

  const filteredBeasts = computed(() => {
    return base.items.value.filter((character) => isBeastTemplate(character))
  })

  const filteredBeastInstances = computed(() => {
    return base.items.value.filter((character) => isBeastInstance(character))
  })

  // The beast currently summoned by the selected character (if any).
  // vessel.beastId may reference a beastInstance (new) or a beast template (legacy).
  const summonedBeast = computed(() => {
    const vessels = selectedCharacter.value?.summonerVessels
    if (!vessels?.length) return null
    const summonedVessel = vessels.find((v) => v.isSummoned && v.beastId)
    if (!summonedVessel) return null
    return base.getById(summonedVessel.beastId) ?? null
  })

  const hasSelectedCharacter = computed(() => {
    return selectedCharacter.value !== null
  })

  // Set by read-only character sheet popups so no descendant can edit or roll
  const forceReadonly = ref(false)

  const canEditSelectedCharacter = computed(() => {
    if (!selectedCharacter.value) return false
    if (forceReadonly.value) return false
    if (selectedCharacter.value.isPublicPreview && !authStore.isAdmin) return false
    // Beast template: only admins can edit
    if (isBeastTemplate(selectedCharacter.value)) {
      return authStore.isAdmin
    }
    // Beast instance: GM in the active campaign can edit, or the player who owns it
    if (isBeastInstance(selectedCharacter.value)) {
      if (authStore.isAdmin) return true
      if (campaignStore.isGMInActiveCampaign) return true
      // Familiars and summoner vessel beasts carry an ownerId set to their creator
      if (selectedCharacter.value.ownerId && selectedCharacter.value.ownerId === authStore.user?.uid) return true
      return false
    }
    // Player characters and NPCs
    if (authStore.isAdmin) return true
    if (!authStore.isAuthenticated) return false
    return selectedCharacter.value.ownerId === authStore.user?.uid
  })

  const update = async (entity) => {
    const snapshot = JSON.parse(serialize(entity))
    const requestGeneration = generation
    const previous = updateQueues.get(entity.id)
    const operation = (previous
      ? previous.catch(() => null)
      : Promise.resolve(null)
    ).then(async (previousUpdate) => {
      if (
        previousUpdate?.id === entity.id &&
        Number.isSafeInteger(previousUpdate.revision) &&
        snapshot.revision === previousUpdate.revision - 1
      ) {
        snapshot.revision = previousUpdate.revision
      }

      const updatedEntity = await CharacterService.update(snapshot)
      if (requestGeneration !== generation) return updatedEntity

      confirmedCharacters.set(entity.id, serialize(updatedEntity))
      const current = selectedCharacter.value?.id === entity.id ? selectedCharacter.value : base.getById(entity.id)
      if (current) {
        mergeCharacterAcknowledgement(current, snapshot, updatedEntity)
      }
      const idx = base.allItems.value.findIndex((c) => c.id === entity.id)
      if (idx !== -1 && current) {
        base.allItems.value[idx] = current
      } else if (idx !== -1) {
        base.allItems.value[idx] = updatedEntity
      }
      return updatedEntity
    })

    updateQueues.set(entity.id, operation)
    try {
      return await operation
    } finally {
      if (updateQueues.get(entity.id) === operation) updateQueues.delete(entity.id)
    }
  }

  const transferOwnership = async (characterId, newOwnerId) => {
    const character = base.getById(characterId)
    if (!character) throw new Error('Character must be loaded before transferring ownership')
    const updated = await CharacterService.transferOwnership(characterId, newOwnerId, character.revision ?? 0)
    // Remove from store since current user no longer owns it
    base.allItems.value = base.allItems.value.filter((c) => c.id !== characterId)
    if (selectedCharacter.value?.id === characterId) {
      selectedCharacter.value = null
    }
    return updated
  }

  const deleteCharacter = async (character) => {
    if (!character) return
    await base.remove(character)
    if (selectedCharacter.value?.id === character.id) {
      selectedCharacter.value = null
    }
  }

  /**
   * Update a character in the local store from a socket event, without making
   * an API call.  Used to apply character stat changes broadcast by other
   * clients (e.g. HP or defense edited via the token info area on the tabletop).
   *
   * @param {Object} character - The full updated character object received from socket
   */
  // IDs of characters currently being merged from a socket update.
  // Cleared after a macrotask so that Vue's post-flush watchers can read the flag
  // and skip echo-saving the just-received data.
  const _socketUpdateSet = new Set()
  const markSocketUpdate = (characterId) => {
    _socketUpdateSet.add(characterId)
    setTimeout(() => _socketUpdateSet.delete(characterId), 0)
  }

  const isSocketUpdatePending = (characterId) => _socketUpdateSet.has(characterId)

  const updateFromSocket = (character) => {
    if (!character?.id) return
    const idx = base.allItems.value.findIndex((c) => c.id === character.id)
    if (idx !== -1) {
      const current = selectedCharacter.value?.id === character.id ? selectedCharacter.value : base.allItems.value[idx]
      if ((character.revision ?? 0) <= (current.revision ?? 0)) return
      if (confirmedCharacters.get(character.id) !== serialize(current)) return reloadForCharacterConflict()
      markSocketUpdate(character.id)
      Object.assign(current, character)
      base.allItems.value[idx] = current
      confirmedCharacters.set(character.id, serialize(character))
    }
  }

  const applyEquipmentTransfer = (character) => {
    const current = selectedCharacter.value?.id === character.id ? selectedCharacter.value : base.getById(character.id)
    if (!current) return
    const confirmed = confirmedCharacters.get(character.id)
    if (!confirmed || serialize(current.equipment) !== serialize(JSON.parse(confirmed).equipment)) {
      reloadForCharacterConflict()
      return
    }
    confirmedCharacters.set(character.id, serialize(character))
    current.equipment = character.equipment
    current.revision = character.revision
  }

  return {
    characters: base.items,
    selectedCharacter,
    isLoading: base.isLoading,
    error: base.error,
    fetch,
    reset,
    create,
    update,
    remove: base.remove,
    transferOwnership,
    deleteCharacter,
    selectCharacter,
    deselectCharacter,
    getById: base.getById,
    filteredCharacters,
    filteredBeasts,
    filteredBeastInstances,
    summonedBeast,
    hasSelectedCharacter,
    canEditSelectedCharacter,
    forceReadonly,
    updateFromSocket,
    isSocketUpdatePending,
    applyEquipmentTransfer,
  }
})
