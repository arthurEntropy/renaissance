<template>
    <div class="character-sheet">
        <div v-if="saveError" role="alert">
            {{ saveError }} <button type="button" @click="retrySave">Retry save</button>
        </div>
        <div class="character-sheet-content">

            <!-- Top Row -->
            <div class="top-section">
                <CharacterProfile @close-sheet="handleClose" />
                <DiceBox />
                <CharacterNotes />
            </div>

            <!-- Character Stats and Details -->
            <div class="character-stats-section">
                <CoreAbilityColumn :column="CORE_ABILITIES.BODY" />
                <CoreAbilityColumn :column="CORE_ABILITIES.HEART" />
                <CoreAbilityColumn :column="CORE_ABILITIES.WITS" />
                <ConditionsColumn :is-edit-mode="canEdit" />
                <template v-for="sectionKey in orderedSectionKeys" :key="sectionKey">
                    <EngagementTable v-if="sectionKey === 'engagement'" :can-edit="canEdit" />
                    <EquipmentTable v-else-if="sectionKey === 'equipment'" :is-edit-mode="canEdit" />
                    <AbilitiesTable v-else-if="sectionKey === 'abilities'" :canEdit="canEdit" />
                    <BiomeSection v-else-if="sectionKey === 'biome'" />
                    <AcrobatSection v-else-if="sectionKey === 'acrobat'" />
                    <WitchcraftSection v-else-if="sectionKey === 'witchcraft'" />
                    <SummonerSection v-else-if="sectionKey === 'summoner'" />
                    <HunterSection v-else-if="sectionKey === 'hunter'" />
                </template>
            </div>
        </div>

        <!-- Read-only popup for characters opened from within a section (e.g. familiar choices).
             Owned here because it swaps selectedCharacter, which would unmount character-specific sections. -->
        <CharacterSheetPopup v-if="popupCharacter" :character="popupCharacter" readonly
            @close="popupCharacter = null" />
    </div>
</template>

<script setup>
import { computed, provide, ref, watch } from 'vue'
import { useCharacterStatWatchers } from '@/composables/useCharacterStatWatchers'
import { useCharactersStore } from '@/stores/charactersStore'
import { useEquipmentStore } from '@/stores/equipmentStore'
import { useConceptsStore } from '@/stores/conceptsStore'
import { CORE_ABILITIES } from '@shared/constants/characterConstants'
import { BIOME_MESTIERI } from '@shared/constants/biomeTags'
import { WITCH_MESTIERE_NAME } from '@/constants/witchcraftConstants'
import { SUMMONER_MESTIERE_NAME } from '@/constants/summonerConstants'
import { HUNTER_MESTIERE_NAME } from '@/constants/hunterConstants'
import { ACROBAT_MESTIERE_NAME } from '@/constants/acrobatConstants'
import { DEFAULT_SECTION_ORDER } from '@/constants/characterSheetConstants'
import CharacterProfile from '@/components/features/characterSheet/characterProfile/CharacterProfile.vue'
import CharacterNotes from '@/components/features/characterSheet/characterNotes/CharacterNotes.vue'
import CoreAbilityColumn from '@/components/features/characterSheet/coreAbilityColumns/CoreAbilityColumn.vue'
import ConditionsColumn from '@/components/features/characterSheet/conditions/ConditionsColumn.vue'
import EquipmentTable from '@/components/features/characterSheet/equipmentTable/EquipmentTable.vue'
import AbilitiesTable from '@/components/features/characterSheet/abilitiesTable/AbilitiesTable.vue'
import EngagementTable from '@/components/features/characterSheet/engagementTable/EngagementTable.vue'
import DiceBox from '@/components/features/characterSheet/diceBox/DiceBox.vue'
import BiomeSection from '@/components/features/characterSheet/biome/BiomeSection.vue'
import AcrobatSection from '@/components/features/characterSheet/acrobat/AcrobatSection.vue'
import WitchcraftSection from '@/components/features/characterSheet/witchcraftTracker/WitchcraftSection.vue'
import SummonerSection from '@/components/features/characterSheet/summonerSection/SummonerSection.vue'
import CharacterSheetPopup from '@/components/features/tabletop/CharacterSheetPopup.vue'
import HunterSection from '@/components/features/characterSheet/hunterSection/HunterSection.vue'

const emit = defineEmits(['close'])

const charactersStore = useCharactersStore()
const conceptsStore = useConceptsStore()
const equipmentStore = useEquipmentStore()

const selectedCharacter = computed(() => charactersStore.selectedCharacter)

const { saveError, retrySave } = useCharacterStatWatchers(selectedCharacter, computed(() => equipmentStore.equipment || []))

const canEdit = computed(() => charactersStore.canEditSelectedCharacter)

const showBiomeSection = computed(() => {
    if (!selectedCharacter.value?.mestiereId) return false
    const mestiere = conceptsStore.mestieri.find(m => m.id === selectedCharacter.value.mestiereId)
    return mestiere != null && BIOME_MESTIERI.includes(mestiere.name.toLowerCase())
})

const showAcrobatSection = computed(() => {
    if (!selectedCharacter.value?.mestiereId) return false
    const mestiere = conceptsStore.mestieri.find(m => m.id === selectedCharacter.value.mestiereId)
    return mestiere?.name?.toLowerCase() === ACROBAT_MESTIERE_NAME
})

const showWitchcraftSection = computed(() => {
    if (!selectedCharacter.value?.mestiereId) return false
    const mestiere = conceptsStore.mestieri.find(m => m.id === selectedCharacter.value.mestiereId)
    return mestiere?.name?.toLowerCase() === WITCH_MESTIERE_NAME
})

const showSummonerSection = computed(() => {
    if (!selectedCharacter.value?.mestiereId) return false
    const mestiere = conceptsStore.mestieri.find(m => m.id === selectedCharacter.value.mestiereId)
    return mestiere?.name?.toLowerCase() === SUMMONER_MESTIERE_NAME
})

const showHunterSection = computed(() => {
    if (!selectedCharacter.value?.mestiereId) return false
    const mestiere = conceptsStore.mestieri.find(m => m.id === selectedCharacter.value.mestiereId)
    return mestiere?.name?.toLowerCase() === HUNTER_MESTIERE_NAME
})

const SECTION_VISIBILITY = computed(() => ({
    engagement: true,
    equipment: true,
    abilities: true,
    biome: showBiomeSection.value,
    acrobat: showAcrobatSection.value,
    witchcraft: showWitchcraftSection.value,
    summoner: showSummonerSection.value,
    hunter: showHunterSection.value,
}))

const popupCharacter = ref(null)
provide('openCharacterSheetPopup', (character) => { popupCharacter.value = character })

// Compute the ordered list of visible section keys, respecting character's saved order
const liveSectionKeys = computed(() => {
    const stored = selectedCharacter.value?.sectionOrder ?? []
    const base = stored.length
        ? [...stored.filter(k => DEFAULT_SECTION_ORDER.includes(k)), ...DEFAULT_SECTION_ORDER.filter(k => !stored.includes(k))]
        : DEFAULT_SECTION_ORDER
    return base.filter(k => SECTION_VISIBILITY.value[k])
})

// Freeze the section list while the popup is open: it temporarily selects another character,
// and sections (and any modals they host) must stay mounted underneath it.
const orderedSectionKeys = ref(liveSectionKeys.value)
watch([liveSectionKeys, popupCharacter], ([keys, popup]) => {
    if (!popup) orderedSectionKeys.value = keys
})

const handleClose = () => {
    emit('close')
}
</script>

<style scoped>
.character-sheet {
    width: 100%;
    padding: var(--space-lg);
}

.character-sheet-content {
    border-radius: var(--radius-5);
    max-width: 1120px;
    margin: 0 auto;
    padding: var(--space-lg);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-bottom: var(--space-lg);
}

.top-section {
    display: flex;
    width: 100%;
    gap: var(--space-lg);
    justify-content: center;
    margin-bottom: var(--space-lg);
    height: 230px;
}

@media (max-width: var(--breakpoint-md)) {
    .top-section {
        flex-direction: column;
        align-items: center;
    }
}

.character-stats-section {
    display: flex;
    flex-wrap: wrap;
    width: 100%;
    justify-content: center;
    gap: var(--space-lg);
    align-items: flex-start;
}

@media (max-width: var(--breakpoint-lg)) {
    .character-stats-section {
        gap: var(--space-md);
    }
}

@media (max-width: var(--breakpoint-sm)) {
    .character-sheet {
        padding: var(--space-md);
    }

    .character-sheet-content {
        border-radius: 0;
        padding: var(--space-md);
    }
}
</style>
