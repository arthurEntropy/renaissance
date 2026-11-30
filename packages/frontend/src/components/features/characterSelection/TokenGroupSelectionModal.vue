<template>
    <BaseModal :open="true" width="min(1300px, 96vw)" :close-on-escape="!sheetCharacter && !busy" @close="close">
        <template #header>
            <div class="selection-header">
                <h2>Add combatants</h2>
                <div class="challenge-summary" aria-label="Challenge calculator">
                    <span>Group: {{ currentChallenge }}</span>
                    <span>Selected: {{ selectionChallenge }}</span>
                    <span>Total: {{ formatChallenge(currentChallenge + selectionChallenge) }}</span>
                </div>
                <button type="button" class="close-button" aria-label="Close" :disabled="busy" @click="close">
                    <XMarkIcon />
                </button>
            </div>
        </template>

        <div class="selection-tabs" role="tablist" aria-label="Combatant type">
            <button v-for="tab in tabs" :key="tab.id" type="button" role="tab" :aria-selected="activeTab === tab.id"
                :class="{ active: activeTab === tab.id }" :disabled="busy" @click="switchTab(tab.id)">{{ tab.label
                }}</button>
        </div>
        <p class="selection-hint">Click a card to add it, or Shift-click to select multiple.</p>
        <FilterBar v-if="activeTab === 'beasts'" v-model:search-query="searchQuery"
            v-model:selected-tags="selectedTypes" v-model:group-by="groupBy" v-model:order-by="orderBy"
            :tag-groups="tagGroups" tag-picker-mode="cascade" :group-options="groupOptions"
            :order-options="orderOptions" :stats="[{ label: 'Creatures', value: filteredBeasts.length }]"
            :hide-to-top-button="true" search-placeholder="Search creatures...">
            <template #controls-center>
                <BiomeTagsCyclePicker v-model:augment-tags="augmentTags" v-model:inhibit-tags="inhibitTags" compact />
            </template>
        </FilterBar>
        <div v-else class="active-action">
            <ActionButton variant="primary" size="small" :disabled="busy || saveFailed"
                :text="activeTab === 'pcs' ? 'Add All Active PCs' : 'Add All Active NPCs'" @click="addActive" />
        </div>

        <div v-for="section in sections" :key="section.id" class="selection-section">
            <h3 v-if="section.name">{{ section.name }}</h3>
            <div class="selection-grid">
                <ConceptCard v-for="character in section.items" :key="character.id" :concept="character"
                    :expansions="expansionStore.items" class="edit-hover-area selection-card"
                    :class="{ selected: isSelected(character), 'in-group': isExisting(character) }"
                    @select="handleSelect">
                    <span v-if="isSelected(character)" class="selection-check" aria-label="Selected">
                        <CheckIcon />
                    </span>
                    <span v-if="isExisting(character)" class="in-group-label">In group</span>
                    <FloatingActionButton :variant="FAB_TYPES.EXPAND" :visibility="FAB_VISIBILITIES.ON_HOVER"
                        class="inspect-fab" :title="`Inspect ${character.name}`"
                        @click.stop="sheetCharacter = character" @keydown.enter.stop @keydown.space.stop />
                    <div v-if="activeTab === 'beasts' && isSelected(character)" class="quantity" @click.stop
                        @keydown.enter.stop @keydown.space.stop>
                        <div class="quantity-controls">
                            <button type="button" :disabled="busy || quantity(character) <= 1"
                                :aria-label="`Remove one ${character.name}`"
                                @click="changeQuantity(character, -1)">−</button>
                            <span>{{ quantity(character) }}</span>
                            <button type="button" :disabled="busy" :aria-label="`Add one ${character.name}`"
                                @click="changeQuantity(character, 1)">+</button>
                        </div>
                        <span v-if="quantity(character) > 1" class="quantity-label">x{{ quantity(character) }}</span>
                    </div>
                </ConceptCard>
            </div>
        </div>
        <p v-if="!sections.some(section => section.items.length)" class="empty-state">No matching characters.</p>
        <p v-if="saveFailed" class="save-error" role="alert">Group changes could not be saved to the tabletop.</p>

        <template v-if="selections.length || saveFailed" #actions>
            <div class="selection-actions">
                <ActionButton v-if="saveFailed" variant="primary" size="small" :disabled="busy" text="Retry save"
                    @click="retrySave" />
                <span v-if="selections.length">{{ selections.length }} selected</span>
                <ActionButton v-if="selections.length" variant="primary" size="small" :disabled="busy || saveFailed"
                    :text="busy ? 'Adding...' : 'Add selected'" @click="addSelections" />
                <button v-if="selections.length" type="button" class="clear-button" :disabled="busy"
                    @click="selections = []">Clear</button>
            </div>
        </template>
    </BaseModal>
    <CharacterSheetPopup v-if="sheetCharacter" :character="sheetCharacter" readonly @close="sheetCharacter = null" />
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { CheckIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import BaseModal from '@/components/ui/modals/BaseModal.vue'
import ConceptCard from '@/components/ui/cards/concept/ConceptCard.vue'
import FilterBar from '@/components/ui/FilterBar.vue'
import BiomeTagsCyclePicker from '@/components/ui/biome/BiomeTagsCyclePicker.vue'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import FloatingActionButton from '@/components/ui/buttons/FloatingActionButton.vue'
import CharacterSheetPopup from '@/components/features/tabletop/CharacterSheetPopup.vue'
import { FAB_TYPES, FAB_VISIBILITIES } from '@/constants/fab'
import { FILTER_SPECIAL_TAG_GROUP_LABEL } from '@/constants/filterBar'
import { useCharactersStore } from '@/stores/charactersStore'
import { useCampaignStore } from '@/stores/campaignStore'
import { useExpansionsStore } from '@/stores/expansionsStore'
import { useBeastTypesStore } from '@/stores/beastTypesStore'
import { filterBeasts, groupBeastsByType } from '@/utils/bestiaryFilters'
import { formatChallenge, selectedChallenge } from './groupChallenge'

const props = defineProps({
    combatants: { type: Array, required: true },
    currentChallenge: { type: Number, required: true },
    addCombatants: { type: Function, required: true },
    saveGroup: { type: Function, required: true },
})
const emit = defineEmits(['close'])
const charactersStore = useCharactersStore()
const campaignStore = useCampaignStore()
const expansionStore = useExpansionsStore()
const beastTypesStore = useBeastTypesStore()
const tabs = [
    { id: 'pcs', label: 'PCs' },
    { id: 'npcs', label: 'NPCs' },
    { id: 'beasts', label: 'All Other Creatures' },
]
const activeTab = ref('pcs')
const selections = ref([])
const sheetCharacter = ref(null)
const busy = ref(false)
const saveFailed = ref(false)
const searchQuery = ref('')
const selectedTypes = ref([])
const groupBy = ref('')
const orderBy = ref('')
const augmentTags = ref([])
const inhibitTags = ref([])
const groupOptions = [{ value: 'beast-type', label: 'Beast Type' }]
const orderOptions = [
    { value: 'challenge-asc', label: 'Challenge (Low to High)' },
    { value: 'challenge-desc', label: 'Challenge (High to Low)' },
]
const tagGroups = computed(() => [{
    label: FILTER_SPECIAL_TAG_GROUP_LABEL,
    items: [{ id: 'beast-type', name: 'Beast Type', items: beastTypesStore.items.map(type => ({ id: type.id, name: type.name })) }],
}])
const pcs = computed(() => {
    const ids = new Set((campaignStore.activeCampaign?.members || []).flatMap(member => member.characterIds || []))
    return charactersStore.characters.filter(character => ids.has(character.id))
})
const npcs = computed(() => campaignStore.campaignNPCs)
const filteredBeasts = computed(() => filterBeasts(charactersStore.filteredBeasts, {
    searchQuery: searchQuery.value, selectedTypes: selectedTypes.value,
    augmentTags: augmentTags.value, inhibitTags: inhibitTags.value, orderBy: orderBy.value,
}))
const sections = computed(() => {
    if (activeTab.value === 'beasts' && groupBy.value === 'beast-type') {
        return groupBeastsByType(filteredBeasts.value, beastTypesStore.items)
    }
    return [{ id: 'all', items: activeTab.value === 'pcs' ? pcs.value : activeTab.value === 'npcs' ? npcs.value : filteredBeasts.value }]
})
const existingIds = computed(() => new Set(props.combatants.map(combatant => combatant.characterId)))
const selectionChallenge = computed(() => selectedChallenge(selections.value, existingIds.value))
const type = computed(() => activeTab.value === 'pcs' ? 'pc' : activeTab.value === 'npcs' ? 'npc' : 'beast')

onMounted(() => {
    Promise.all([expansionStore.fetch(), beastTypesStore.fetch()])
        .catch(error => console.error('[TokenGroupSelectionModal] Failed to load filters:', error))
})

function isExisting(character) {
    return type.value !== 'beast' && existingIds.value.has(character.id)
}
function isSelected(character) {
    return selections.value.some(selection => selection.character.id === character.id)
}
function quantity(character) {
    return selections.value.find(selection => selection.character.id === character.id)?.quantity ?? 1
}
function changeQuantity(character, delta) {
    const selection = selections.value.find(item => item.character.id === character.id)
    if (selection) selection.quantity = Math.max(1, selection.quantity + delta)
}
function switchTab(tab) {
    if (activeTab.value === tab) return
    activeTab.value = tab
    selections.value = []
}
function close() {
    if (!busy.value && !sheetCharacter.value) emit('close')
}
function handleSelect(character, event) {
    if (busy.value || saveFailed.value || isExisting(character)) return
    if (event.shiftKey) {
        event.preventDefault()
        selections.value = isSelected(character)
            ? selections.value.filter(item => item.character.id !== character.id)
            : [...selections.value, { character, type: type.value, quantity: 1 }]
    } else {
        void add([{ character, type: type.value, quantity: 1 }])
    }
}
async function add(items) {
    if (!items.length || busy.value) return
    busy.value = true
    try {
        const result = await props.addCombatants(items)
        selections.value = result.remaining
        saveFailed.value = result.saveFailed
        if (!result.remaining.length && !result.saveFailed) emit('close')
    } finally {
        busy.value = false
    }
}
function addSelections() {
    void add(selections.value)
}
function addActive() {
    if (saveFailed.value) return
    const inactive = new Set(activeTab.value === 'pcs'
        ? campaignStore.activeCampaign?.lobbyState?.inactivePlayerCharacterIds || []
        : campaignStore.activeCampaign?.lobbyState?.inactiveNpcIds || [])
    const source = activeTab.value === 'pcs' ? pcs.value : npcs.value
    void add(source.filter(character => !inactive.has(character.id) && !existingIds.value.has(character.id))
        .map(character => ({ character, type: type.value, quantity: 1 })))
}
async function retrySave() {
    busy.value = true
    try {
        saveFailed.value = !await props.saveGroup()
        if (!saveFailed.value && !selections.value.length) emit('close')
    } finally {
        busy.value = false
    }
}
</script>

<style scoped>
.selection-header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-md);
    width: 100%;
}

.selection-header h2 {
    margin: 0;
    color: var(--color-primary);
    font-size: var(--font-size-24);
}

.challenge-summary {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-xs);
    margin-left: auto;
}

.challenge-summary span {
    background: var(--color-danger-hover);
    color: var(--color-text-primary);
    border-radius: var(--radius-5);
    padding: var(--space-xs) var(--space-sm);
    font-weight: var(--font-weight-bold);
}

.close-button,
.clear-button {
    background: transparent;
    border: 0;
    color: var(--color-text-secondary);
    cursor: pointer;
}

.close-button svg {
    width: 24px;
    height: 24px;
}

.selection-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
    border-bottom: 1px solid var(--color-border-primary);
}

.selection-tabs button {
    background: transparent;
    border: 0;
    border-bottom: 2px solid transparent;
    padding: var(--space-sm);
    color: var(--color-text-secondary);
    cursor: pointer;
    font-family: var(--font-family-primary);
}

.selection-tabs button.active {
    color: var(--color-primary);
    border-color: var(--color-primary);
}

.selection-hint {
    color: var(--color-text-secondary);
    font-size: var(--font-size-12);
}

.active-action {
    margin-top: var(--space-md);
}

.selection-section h3 {
    color: var(--color-primary);
    margin: var(--space-lg) var(--space-md) 0;
}

.selection-grid {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
}

.selection-card.selected {
    outline: 3px solid var(--color-text-primary);
    outline-offset: -3px;
}

.selection-card.in-group {
    opacity: 0.65;
}

.selection-check {
    position: absolute;
    top: 8px;
    left: 8px;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--color-text-primary);
    color: var(--color-primary-text);
    display: grid;
    place-items: center;
    z-index: 3;
}

.selection-check svg {
    width: 20px;
    height: 20px;
    stroke-width: 3;
}

.in-group-label {
    position: absolute;
    top: 8px;
    left: 8px;
    padding: var(--space-xs);
    background: var(--overlay-black-heavy);
    border-radius: var(--radius-5);
}

.inspect-fab {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 3;
}

.selection-card:focus-within :deep(.inspect-fab) {
    opacity: 1;
    pointer-events: auto;
}

.quantity {
    position: absolute;
    right: var(--space-xl);
    top: calc(var(--space-xl) + 160px);
    z-index: 3;
}

.quantity-controls {
    display: none;
    align-items: center;
    gap: var(--space-sm);
    background: var(--overlay-black-heavy);
    border-radius: var(--radius-5);
    padding: var(--space-xs);
}

.quantity-controls button {
    border: 0;
    background: transparent;
    color: var(--color-white);
    font-size: var(--font-size-20);
    cursor: pointer;
}

.quantity-label {
    color: white;
    font-size: var(--font-size-24);
    font-weight: var(--font-weight-bold);
    text-shadow: 0 1px 4px black;
}

.selection-card:hover .quantity-controls,
.selection-card:focus-within .quantity-controls {
    display: flex;
}

.selection-card:hover .quantity-label,
.selection-card:focus-within .quantity-label {
    display: none;
}

.selection-actions {
    display: flex;
    align-items: center;
    gap: var(--space-md);
}

.empty-state {
    text-align: center;
    color: var(--color-text-secondary);
}

.save-error {
    color: var(--color-danger);
}
</style>
