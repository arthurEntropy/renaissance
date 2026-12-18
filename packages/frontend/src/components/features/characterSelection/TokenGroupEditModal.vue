<template>
    <BaseModal :open="true" width="min(560px, 94vw)" :close-on-escape="!showPicker && !localCharSheetCharacter"
        @close="emit('close')">
        <template #header>
            <div class="tge-header">
                <input v-model="localName" class="tge-name-input" placeholder="Group name…" @blur="saveName"
                    @keyup.enter="($event.target).blur()" @keyup.escape="cancelNameEdit" />
                <span class="tge-challenge">Challenge: {{ currentChallenge }}</span>
                <button class="tge-close-btn" aria-label="Close" @click="emit('close')">
                    <XMarkIcon class="tge-close-icon" />
                </button>
            </div>
        </template>

        <div class="tge-body">
            <div v-if="persistError" role="alert">
                {{ persistError }} <button type="button" @click="persistToTabletop">Retry save</button>
            </div>
            <!-- Member token grid (drag to reorder) + inline add slot -->
            <div class="tge-token-grid" :class="{ 'tge-token-grid--empty': localCombatants.length === 0 }">
                <draggable v-if="localCombatants.length > 0" v-model="localCombatants" item-key="id" tag="div"
                    class="tge-token-drag-list" ghost-class="tge-token--ghost" :animation="150" @end="onReorder">
                    <template #item="{ element: combatant }">
                        <div class="tge-token-wrap edit-hover-area">
                            <component :is="combatant.type === 'beast' ? BeastToken : CharacterToken"
                                v-bind="getTokenProps(combatant)" />
                            <!-- Duplicate FAB: top-center, beast instances only -->
                            <FloatingActionButton v-if="combatant.type === 'beast'" :variant="FAB_TYPES.DUPLICATE"
                                :size="FAB_SIZES.SMALL" :visibility="FAB_VISIBILITIES.ON_HOVER"
                                class="tge-duplicate-fab" title="Add another instance of this beast"
                                @click.stop="duplicateBeastInstance(combatant)" />
                        </div>
                    </template>
                </draggable>

                <!-- Ghost + slot: always at the end of the grid -->
                <button type="button" class="tge-add-slot" @click="showPicker = true" aria-label="Add combatant">
                    <PlusIcon class="tge-add-slot-icon" />
                </button>
            </div>
        </div>

        <!-- Footer: visibility + trash actions -->
        <template #actions>
            <div class="tge-footer-actions">
                <FloatingActionButton :variant="FAB_TYPES.VISIBILITY" :size="FAB_SIZES.SMALL"
                    :visibility="FAB_VISIBILITIES.ALWAYS" :is-active="groupVisibilityState !== 'hidden'"
                    :title="groupVisibilityState === 'hidden' ? 'Show group' : 'Hide group'"
                    @click="toggleVisibility" />
                <FloatingActionButton :variant="FAB_TYPES.TRASH" :size="FAB_SIZES.SMALL"
                    :visibility="FAB_VISIBILITIES.ALWAYS" title="Delete group" @click="deleteGroup" />
            </div>
        </template>

    </BaseModal>

    <TokenGroupSelectionModal v-if="showPicker" :combatants="localCombatants"
        :current-challenge="currentChallenge" :add-combatants="addCombatants" :save-group="persistToTabletop"
        @close="showPicker = false" />
    <!-- Local CharacterSheetPopup (opens when a token is clicked) -->
    <CharacterSheetPopup v-if="localCharSheetCharacter" :character="localCharSheetCharacter"
        @close="closeLocalCharSheet" />
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { PlusIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import draggable from 'vuedraggable'
import BaseModal from '@/components/ui/modals/BaseModal.vue'
import FloatingActionButton from '@/components/ui/buttons/FloatingActionButton.vue'
import CharacterToken from '@/components/features/characterSelection/CharacterToken.vue'
import BeastToken from '@/components/features/characterSelection/BeastToken.vue'
import TokenGroupSelectionModal from '@/components/features/characterSelection/TokenGroupSelectionModal.vue'
import { FAB_TYPES, FAB_SIZES, FAB_VISIBILITIES } from '@/constants/fab'
import { useCharacterContextStore } from '@/stores/characterContextStore'
import { useCharactersStore } from '@/stores/charactersStore'
import { useCampaignStore } from '@/stores/campaignStore'
import { useTabletopSharedCanvas } from '@/composables/useTabletopSharedCanvas'
import { pickNextCircledSuffix } from '@shared/utils/letterSuffix'
import { useConfirm } from '@/composables/useConfirm'
import CharacterSheetPopup from '@/components/features/tabletop/CharacterSheetPopup.vue'
import { groupChallenge } from './groupChallenge'

const props = defineProps({
    groupId: { type: String, required: true },
})

const emit = defineEmits(['close'])

const route = useRoute()
const characterContextStore = useCharacterContextStore()
const charactersStore = useCharactersStore()
const campaignStore = useCampaignStore()
const { placedCharacterIds, hiddenCharacterIds, setCharactersVisibility, removeTokensByCharacterIds } = useTabletopSharedCanvas()
let groupRevision = campaignStore.tabletops.find((tabletop) => tabletop.id === route.params.tabletopId)?.revision ?? 0
const persistError = ref('')

// ─── Group data ───────────────────────────────────────────────────────────────

const group = computed(() => characterContextStore.pinnedGroupsById[props.groupId])
const localName = ref(group.value?.name ?? '')
const localCombatants = ref([...(group.value?.combatants ?? [])])
const currentChallenge = computed(() => groupChallenge(localCombatants.value.map(c => resolveCharacterById(c.characterId))))

// Sync name if group changes externally
watch(() => group.value?.name, (name) => {
    if (name !== undefined) localName.value = name
})

// Sync combatants if group changes externally (avoid overwriting local edits in progress)
watch(() => group.value?.combatants, (combatants) => {
    if (combatants) localCombatants.value = [...combatants]
}, { deep: true })

// ─── Visibility ───────────────────────────────────────────────────────────────

const groupVisibilityState = computed(() => {
    const members = localCombatants.value
    const placed = members.filter(c => placedCharacterIds.value.has(c.characterId))
    if (placed.length === 0) return 'visible'
    let anyHidden = false, anyVisible = false
    for (const c of placed) {
        if (hiddenCharacterIds.value.has(c.characterId)) anyHidden = true
        else anyVisible = true
    }
    if (anyHidden && anyVisible) return 'mixed'
    return anyHidden ? 'hidden' : 'visible'
})

function toggleVisibility() {
    const newHidden = groupVisibilityState.value !== 'hidden'
    setCharactersVisibility(localCombatants.value.map(c => c.characterId), newHidden)
}

// ─── Name editing ─────────────────────────────────────────────────────────────

const originalName = ref(group.value?.name ?? '')

function saveName() {
    const trimmed = localName.value.trim()
    if (!trimmed) { localName.value = originalName.value; return }
    characterContextStore.updatePinnedGroup(props.groupId, { name: trimmed })
    originalName.value = trimmed
    persistToTabletop()
}

function cancelNameEdit() {
    localName.value = originalName.value
}

// ─── Delete group ─────────────────────────────────────────────────────────────

async function deleteGroup() {
    const { confirm } = useConfirm()
    if (!await confirm(`Delete group "${localName.value}"? This cannot be undone.`)) return
    // Remove beast instances created for this group
    const cid = campaignStore.activeCampaign?.id
    if (cid) {
        const beastDeletes = localCombatants.value
            .filter(c => c.type === 'beast')
            .map(c => campaignStore.deleteCampaignBeastInstance(cid, c.characterId).catch(() => { }))
        await Promise.all(beastDeletes)
    }
    // Remove tokens from the tabletop canvas
    removeTokensByCharacterIds(new Set(localCombatants.value.map(c => c.characterId)))
    // Remove from store
    characterContextStore.unpinGroup(props.groupId)
    // Persist the new (without this group) combatGroups
    persistToTabletop()
    emit('close')
}

// ─── Local CharacterSheetPopup state ─────────────────────────────────────────

const localCharSheetCharacter = ref(null)

function openLocalCharSheet(character) {
    localCharSheetCharacter.value = character
}

function closeLocalCharSheet() {
    localCharSheetCharacter.value = null
}

// ─── Member management ────────────────────────────────────────────────────────

function resolveCharacterById(id) {
    return charactersStore.getById(id)
        || (campaignStore.campaignCharacters || []).find(c => c?.id === id)
        || null
}

function getTokenProps(combatant) {
    const character = resolveCharacterById(combatant.characterId)
    if (!character) return {}
    const base = {
        disableDefaultClick: true,
        showRemoveFab: true,
        onRemove: () => removeMember(combatant),
        onClick: () => openLocalCharSheet(character),
    }
    if (combatant.type === 'beast') return { ...base, beast: character }
    return { ...base, character }
}

async function removeMember(combatant) {
    if (combatant.type === 'beast') {
        const cid = campaignStore.activeCampaign?.id
        if (cid) {
            try { await campaignStore.deleteCampaignBeastInstance(cid, combatant.characterId) }
            catch { /* ignore */ }
        }
    }
    removeTokensByCharacterIds(new Set([combatant.characterId]))
    localCombatants.value = localCombatants.value.filter(c => c.id !== combatant.id)
    commitCombatants()
}

function onReorder() {
    commitCombatants()
}

function commitCombatants() {
    characterContextStore.updateGroupCombatants(props.groupId, [...localCombatants.value])
    persistToTabletop()
}

// ─── Persist to tabletop ──────────────────────────────────────────────────────

function persistToTabletop() {
    const tabletopId = route.params.tabletopId
    const cid = campaignStore.activeCampaign?.id
    if (!tabletopId || !cid) {
        console.error('[TokenGroupEditModal] Cannot persist group without a campaign and tabletop.')
        return Promise.resolve(false)
    }
    const combatGroups = characterContextStore.toCombatGroupsFormat()
    return campaignStore.updateTabletop(cid, tabletopId, { combatGroups, revision: groupRevision })
        .then((updated) => {
            groupRevision = updated.revision
            persistError.value = ''
            return true
        })
        .catch(err => {
            console.error('[TokenGroupEditModal] Failed to persist:', err)
            persistError.value = `Combat groups are not saved: ${err.message}`
            return false
        })
}

const showPicker = ref(false)
const creatingBeastTemplateIdSet = ref(new Set())
const beasts = computed(() => campaignStore.campaignBeastInstances)
const beastPickerTemplates = computed(() => (charactersStore.filteredBeasts || []).filter(b => b?.id))

const getNextBeastInstanceName = (baseName) => {
    // Collect all beast instance IDs currently on this tabletop (across all groups)
    const tabletopBeastIds = new Set(
        Object.values(characterContextStore.pinnedGroupsById)
            .flatMap(g => g.combatants || [])
            .filter(c => c.type === 'beast')
            .map(c => c.characterId)
    )
    const relevant = (beasts.value || []).filter(b => b?.id && tabletopBeastIds.has(b.id))
    const suffix = pickNextCircledSuffix(relevant, baseName)
    return `${baseName} ${suffix}`
}

async function createBeastInstance(templateId) {
    const cid = campaignStore.activeCampaign?.id
    if (!cid || creatingBeastTemplateIdSet.value.has(templateId)) return null
    const template = beastPickerTemplates.value.find(b => b.id === templateId)
    if (!template) return null
    creatingBeastTemplateIdSet.value.add(templateId)
    try {
        const instance = {
            ...template,
            id: null,
            name: getNextBeastInstanceName(template.name),
            characterType: 'beastInstance',
            templateId: template.id,
            campaignId: cid,
            tabletopId: route.params.tabletopId || null,
            createdAt: new Date().toISOString(),
            lastModified: new Date().toISOString(),
        }
        return await campaignStore.createCampaignCharacter(cid, instance)
    } catch (err) {
        console.error('[TokenGroupEditModal] Failed to create beast instance:', err)
        return null
    } finally {
        creatingBeastTemplateIdSet.value.delete(templateId)
    }
}

/** Duplicate FAB handler: create another instance from the same template and add it to the group. */
async function duplicateBeastInstance(combatant) {
    const beastInst = resolveCharacterById(combatant.characterId)
    const templateId = beastInst?.templateId
    if (!templateId) return
    const created = await createBeastInstance(templateId)
    if (!created?.id) return
    localCombatants.value = [
        ...localCombatants.value,
        { id: `beast:${created.id}`, type: 'beast', characterId: created.id },
    ]
    commitCombatants()
}

async function addCombatants(items) {
    const remaining = []
    let changed = false
    for (const item of items) {
        if (item.type !== 'beast') {
            if (!localCombatants.value.some(c => c.characterId === item.character.id)) {
                localCombatants.value = [...localCombatants.value, {
                    id: `${item.type}:${item.character.id}`, type: item.type, characterId: item.character.id,
                }]
                characterContextStore.updateGroupCombatants(props.groupId, [...localCombatants.value])
                changed = true
            }
            continue
        }
        for (let i = 0; i < item.quantity; i++) {
            const created = await createBeastInstance(item.character.id)
            if (!created?.id) {
                remaining.push({ ...item, quantity: item.quantity - i })
                break
            }
            localCombatants.value = [...localCombatants.value, {
                id: `beast:${created.id}`, type: 'beast', characterId: created.id,
            }]
            characterContextStore.updateGroupCombatants(props.groupId, [...localCombatants.value])
            changed = true
        }
    }
    const saveFailed = changed && !await persistToTabletop()
    if (remaining.length) alert('Some creatures could not be added. Please try again.')
    return { remaining, saveFailed }
}
</script>

<style scoped>
/* ─── Header ──────────────────────────────────────────────────────────────── */
.tge-header {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    width: 100%;
}

.tge-name-input {
    flex: 1;
    min-width: 0;
    background: transparent;
    border: none;
    border-bottom: 1px solid var(--overlay-white-medium);
    color: var(--color-primary);
    font-size: var(--font-size-24);
    font-weight: var(--font-weight-semibold);
    font-family: var(--font-family-primary);
    padding: 0 0 2px 0;
    outline: none;
    transition: border-color var(--transition-fast);
}

.tge-name-input:focus {
    border-bottom-color: var(--color-primary);
}

.tge-challenge {
    background: var(--color-danger-hover);
    color: var(--color-text-primary);
    border-radius: var(--radius-5);
    padding: var(--space-xs) var(--space-sm);
    font-weight: var(--font-weight-bold);
    white-space: nowrap;
}

.tge-close-btn {
    background: none;
    border: none;
    cursor: pointer;
    padding: var(--space-xs);
    color: var(--color-gray-light);
    border-radius: var(--radius-5);
    display: flex;
    align-items: center;
    justify-content: center;
    transition: color var(--transition-fast);
    flex-shrink: 0;
}

.tge-close-btn:hover {
    color: var(--color-white);
}

.tge-close-icon {
    width: 22px;
    height: 22px;
}

/* ─── Body ────────────────────────────────────────────────────────────────── */
.tge-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
    padding-top: var(--space-md);
}

/* Token grid: flex-wrap, bordered dashed container */
.tge-token-grid {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-md);
    align-items: center;
    padding: var(--space-sm);
    border: 1px dashed var(--overlay-white-medium);
    border-radius: var(--radius-10);
    min-height: 72px;
}

/* The draggable list renders as an inline flex row within the grid */
.tge-token-drag-list {
    display: contents;
}

.tge-token-wrap {
    position: relative;
    cursor: grab;
}

.tge-token-wrap:active {
    cursor: grabbing;
}

.tge-duplicate-fab {
    position: absolute;
    top: -10px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2000;
}

.tge-token--ghost {
    opacity: 0.35;
}

/* Inline + slot: round ghost button matching token size */
.tge-add-slot {
    width: 56px;
    height: 56px;
    box-sizing: border-box;
    border: 2px dotted var(--overlay-white-heavy);
    border-radius: 999px;
    color: var(--overlay-white-heavy);
    background: var(--overlay-white-subtle);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    cursor: pointer;
    transition: border-color var(--transition-fast), color var(--transition-fast), transform var(--transition-fast);
}

.tge-add-slot:hover {
    border-color: var(--color-primary);
    color: var(--color-primary);
    transform: scale(1.06);
}

.tge-add-slot-icon {
    width: 18px;
    height: 18px;
    stroke-width: 2.4;
}

/* ─── Footer actions ──────────────────────────────────────────────────────── */
.tge-footer-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-sm);
    width: 100%;
}

</style>
