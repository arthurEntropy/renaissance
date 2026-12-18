import { nextTick, ref, unref, watch, onUnmounted } from 'vue'
import { isBeastInstance } from '@/utils/characterTypeGuards'
import { reloadForTabletopConflict } from '@/utils/tabletopConflict'

export function useTabletopCombatGroups({
    campaignId,
    tabletopId,
    isGM,
    campaignStore,
    charactersStore,
    characterContextStore,
    applyCanvasState,
    broadcastStateUpdate,
}) {
    let _applyingExternalGroups = false
    let _saveTimer = null
    let _revision = 0
    let _dirty = false
    let _saving = false
    const _pendingSaves = new Map()
    const groupsSaveError = ref('')

    function loadFromTabletop(tabletop) {
        if (tabletop?.id === unref(tabletopId)) _revision = tabletop.revision ?? 0
        characterContextStore.setGroupsFromTabletop(tabletop?.combatGroups ?? [])
        characterContextStore.setIsInitiativeActive(tabletop?.isInitiativeActive ?? false)
    }

    function handleExternalState(snapshot) {
        if (_dirty || _saving) {
            if (snapshot.revision > _revision) {
                reloadForTabletopConflict()
                return
            }
            const { combatGroups, isInitiativeActive, ...canvasSnapshot } = snapshot
            applyCanvasState(canvasSnapshot)
            return
        }

        if (!applyCanvasState(snapshot)) return
        const hasGroupData = Array.isArray(snapshot.combatGroups) || snapshot.isInitiativeActive != null
        if (hasGroupData) _applyingExternalGroups = true

        if (Array.isArray(snapshot.combatGroups)) {
            const campaign = unref(campaignId)
            if (campaign) {
                const characterIds = snapshot.combatGroups.flatMap((group) =>
                    (group.combatants || []).map((combatant) => combatant.characterId).filter(Boolean)
                )
                const hasUnknown = characterIds.some((id) =>
                    !charactersStore.getById(id) &&
                    !campaignStore.campaignCharacters.find((character) => character.id === id)
                )
                if (hasUnknown) campaignStore.fetchCampaignCharacters(campaign)
            }
            characterContextStore.setGroupsFromTabletop(snapshot.combatGroups)
        }
        if (snapshot.isInitiativeActive != null) {
            characterContextStore.setIsInitiativeActive(snapshot.isInitiativeActive)
        }
        if (hasGroupData) nextTick(() => { _applyingExternalGroups = false })
    }

    function reconstructCombatGroups(pinnedGroups) {
        return pinnedGroups.map((group) => ({
            id: group.id,
            name: group.name,
            combatants: (group.memberIds || []).map((characterId) => {
                const campaignCharacter = campaignStore.campaignCharacters.find((entry) => entry.id === characterId)
                const type = campaignCharacter
                    ? (isBeastInstance(campaignCharacter) ? 'beast' : 'npc')
                    : 'pc'
                return { id: `${type}:${characterId}`, type, characterId }
            }),
            ...(group.initiativeResults != null ? { initiativeResults: group.initiativeResults } : {}),
        }))
    }

    function capturePendingSave() {
        const cid = unref(campaignId)
        const tid = unref(tabletopId)
        if (!cid || !tid) return null
        return {
            cid,
            tid,
            revision: campaignStore.tabletops.find((tabletop) => tabletop.id === tid)?.revision ?? _revision,
            combatGroups: reconstructCombatGroups(characterContextStore.pinnedGroups),
            isInitiativeActive: characterContextStore.isInitiativeActive,
        }
    }

    async function persistCombatGroups() {
        if (_saving || !_dirty || !_pendingSaves.size) return
        const [key, pending] = _pendingSaves.entries().next().value
        const tabletop = campaignStore.tabletops.find((entry) => entry.id === pending.tid)
        if (tabletop && JSON.stringify(pending.combatGroups) === JSON.stringify(tabletop.combatGroups ?? []) &&
            pending.isInitiativeActive === (tabletop.isInitiativeActive ?? false)) {
            _pendingSaves.delete(key)
            _revision = tabletop.revision ?? 0
            _dirty = _pendingSaves.size > 0 || Boolean(_saveTimer)
            if (_dirty && !_saveTimer) persistCombatGroups()
            return
        }

        _dirty = false
        _saving = true
        try {
            const updated = await campaignStore.updateTabletop(pending.cid, pending.tid, {
                combatGroups: pending.combatGroups,
                isInitiativeActive: pending.isInitiativeActive,
                revision: pending.revision,
            })
            if (unref(tabletopId) === pending.tid) _revision = updated.revision
            groupsSaveError.value = ''
            if (unref(tabletopId) === pending.tid) {
                broadcastStateUpdate({
                    combatGroups: pending.combatGroups,
                    isInitiativeActive: pending.isInitiativeActive,
                    revision: updated.revision,
                })
            }
            if (_pendingSaves.get(key) === pending) _pendingSaves.delete(key)
            _dirty = _pendingSaves.size > 0 || Boolean(_saveTimer)
        } catch (error) {
            _dirty = true
            groupsSaveError.value = `Combat groups are not saved: ${error.message}`
            return
        } finally {
            _saving = false
        }
        if (_dirty && !_saveTimer) persistCombatGroups()
    }

    function scheduleSave() {
        _dirty = true
        const pending = capturePendingSave()
        if (pending) _pendingSaves.set(`${pending.cid}:${pending.tid}`, pending)
        if (_saveTimer) clearTimeout(_saveTimer)
        _saveTimer = setTimeout(() => {
            _saveTimer = null
            persistCombatGroups()
        }, 400)
    }

    watch(
        [() => characterContextStore.pinnedGroups, () => characterContextStore.isInitiativeActive],
        () => {
            if (!unref(isGM) || !unref(campaignId) || !unref(tabletopId)) return
            if (_applyingExternalGroups) return
            if (!_dirty && !_saving) {
                _revision = campaignStore.tabletops.find((tabletop) => tabletop.id === unref(tabletopId))?.revision ?? 0
            }
            scheduleSave()
        },
        { deep: true }
    )

    watch(
        () => {
            if (characterContextStore.pinnedGroupIds.length > 0) return null
            const tid = unref(tabletopId)
            if (!tid) return null
            const tabletop = campaignStore.tabletops.find((entry) => entry.id === tid)
            if (!Array.isArray(tabletop?.combatGroups) || tabletop.combatGroups.length === 0) return null
            return tabletop.combatGroups
        },
        (combatGroups) => {
            if (!combatGroups || _dirty || _saving) return
            const tabletop = campaignStore.tabletops.find((entry) => entry.id === unref(tabletopId))
            if (!tabletop) return
            loadFromTabletop({ ...tabletop, combatGroups })
        },
        { immediate: true }
    )

    watch(isGM, (gm) => {
        if (!unref(gm) || !unref(campaignId) || !unref(tabletopId)) return
        if (characterContextStore.pinnedGroupIds.length > 0) return
        const tabletop = campaignStore.tabletops.find((entry) => entry.id === unref(tabletopId))
        if (tabletop) loadFromTabletop(tabletop)
    })

    watch(tabletopId, (newId, oldId) => {
        if (!newId || newId === oldId) return
        _revision = campaignStore.tabletops.find((tabletop) => tabletop.id === newId)?.revision ?? 0
        if (_saveTimer) {
            clearTimeout(_saveTimer)
            _saveTimer = null
            persistCombatGroups()
        }
    })

    onUnmounted(() => {
        if (_saveTimer) {
            clearTimeout(_saveTimer)
            _saveTimer = null
        }
        persistCombatGroups()
        characterContextStore.clearPinnedGroups()
    })

    return {
        groupsSaveError,
        handleExternalState,
        loadFromTabletop,
        persistCombatGroups,
    }
}
