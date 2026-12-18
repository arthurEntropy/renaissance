<template>
    <BaseModal title="Choose Familiar" width="420px" @close="emit('close')">
        <div class="familiar-modal-body">
            <p class="familiar-modal-hint">
                Choose a non-Humanoid creature of Challenge 5 or less as your familiar.
            </p>

            <div v-if="eligibleBeasts.length === 0" class="familiar-modal-empty">
                No eligible creatures found (non-Humanoid, Challenge 5 or less).
            </div>

            <div v-else class="beast-list">
                <div v-for="beast in eligibleBeasts" :key="beast.id" role="button" tabindex="0" class="beast-row"
                    :class="{ 'beast-row--selected': selectedBeastId === beast.id }" @click="selectedBeastId = beast.id"
                    @keydown.enter.self.prevent="selectedBeastId = beast.id"
                    @keydown.space.self.prevent="selectedBeastId = beast.id">
                    <div class="beast-row__art">
                        <img v-if="beast.featuredArtUrls?.[0]"
                            :src="getOptimizedImageUrl(beast.featuredArtUrls[0], MIDJOURNEY_IMAGE_CONTEXTS.THUMBNAIL)"
                            class="beast-row__img" alt="" loading="lazy" decoding="async" />
                        <SparklesIcon v-else class="beast-row__placeholder-icon" />
                    </div>
                    <span class="beast-row__name">{{ beast.name }}</span>
                    <CheckCircleIcon v-if="selectedBeastId === beast.id" class="beast-row__check" />
                    <span class="beast-row__challenge" title="Challenge">{{ beast.challenge ?? 0 }}</span>
                    <FloatingActionButton :variant="FAB_TYPES.EXPAND" :size="FAB_SIZES.SMALL"
                        :visibility="FAB_VISIBILITIES.ALWAYS" title="View stats" @click.stop="previewCreature(beast)" />
                </div>
            </div>
        </div>

        <template #actions>
            <ActionButton variant="neutral" size="large" text="Cancel" @click="emit('close')" type="button" />
            <ActionButton variant="primary" size="large" text="Choose" :disabled="!selectedBeastId || isSaving"
                @click="handleChoose" />
        </template>
    </BaseModal>

    <CharacterSheetPopup v-if="previewBeast" :character="previewBeast" readonly @close="previewBeast = null" />
</template>

<script setup>
import { ref, computed, inject } from 'vue'
import { SparklesIcon, CheckCircleIcon } from '@heroicons/vue/24/outline'
import BaseModal from '@/components/ui/modals/BaseModal.vue'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import FloatingActionButton from '@/components/ui/buttons/FloatingActionButton.vue'
import CharacterSheetPopup from '@/components/features/tabletop/CharacterSheetPopup.vue'
import { FAB_TYPES, FAB_SIZES, FAB_VISIBILITIES } from '@/constants/fab'
import { useBeastTypesStore } from '@/stores/beastTypesStore'
import { useCharactersStore } from '@/stores/charactersStore'
import { useAuthStore } from '@/stores/authStore'
import { useCampaignStore } from '@/stores/campaignStore'
import { createDefaultBeastInstance } from '@shared/types/character'
import { useConfirm } from '@/composables/useConfirm'
import { getOptimizedImageUrl } from '@/utils/imageOptimization'
import { MIDJOURNEY_IMAGE_CONTEXTS } from '@shared/constants/artConstants.js'

const emit = defineEmits(['close', 'chosen'])

const charactersStore = useCharactersStore()
const authStore = useAuthStore()
const campaignStore = useCampaignStore()

const beastTypesStore = useBeastTypesStore()

const MAX_FAMILIAR_CHALLENGE = 5
const HUMANOID_TYPE_NAME = 'humanoid'

const selectedBeastId = ref(null)
const previewBeast = ref(null)

// CharacterSheet owns the popup so it survives the selected-character swap; fall back to a local one elsewhere
const openCharacterSheetPopup = inject('openCharacterSheetPopup', null)
const previewCreature = (beast) => {
    if (openCharacterSheetPopup) openCharacterSheetPopup(beast)
    else previewBeast.value = beast
}
const isSaving = ref(false)

beastTypesStore.fetch()

const humanoidTypeIds = computed(() =>
    beastTypesStore.items.filter(t => t.name?.toLowerCase() === HUMANOID_TYPE_NAME).map(t => t.id)
)

const eligibleBeasts = computed(() =>
    charactersStore.filteredBeasts
        .filter(b => (b.challenge ?? 0) <= MAX_FAMILIAR_CHALLENGE)
        .filter(b => !(b.beastTypeIds ?? []).some(id => humanoidTypeIds.value.includes(id)))
        .slice().sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
)

async function handleChoose() {
    if (!selectedBeastId.value || isSaving.value) return

    const beast = eligibleBeasts.value.find(b => b.id === selectedBeastId.value)
    if (!beast) return

    const { confirm } = useConfirm()
    const confirmed = await confirm(`Choose "${beast.name}" as your familiar?`)
    if (!confirmed) return

    isSaving.value = true
    try {
        // Build a beastInstance from the template, keeping all gameplay stats.
        // Using beastInstance (not playerCharacter) keeps the familiar out of the
        // regular characters list and ties it to the Witch who created it.
        const campaignId = campaignStore.activeCampaign?.id ?? null
        const familiar = {
            ...createDefaultBeastInstance(campaignId, beast.id),
            // Copy all gameplay data from the template
            name: beast.name,
            featuredArtUrls: beast.featuredArtUrls ? [...beast.featuredArtUrls] : [],
            speed: beast.speed ? { ...beast.speed } : { current: 0, base: 0 },
            body: beast.body ?? 0,
            heart: beast.heart ?? 0,
            wits: beast.wits ?? 0,
            skills: beast.skills ? beast.skills.map(s => ({ ...s })) : undefined,
            abilities: beast.abilities ? beast.abilities.map(a => ({ ...a })) : [],
            endurance: beast.endurance ? { ...beast.endurance } : { current: 0, base: 0 },
            hope: beast.hope ? { ...beast.hope } : { current: 0, base: 0 },
            defense: beast.defense ? { ...beast.defense } : { current: 0, base: 0 },
            notes: beast.notes ?? '',
            // Bitmask fields
            size: beast.size ?? 1,
            reach: beast.reach ?? 5,
            challenge: beast.challenge ?? 0,
            description: beast.description ?? '',
            hasDarkvision: beast.hasDarkvision ?? false,
            hasBlindsight: beast.hasBlindsight ?? false,
            hasTremorsense: beast.hasTremorsense ?? false,
            hasTruesight: beast.hasTruesight ?? false,
            burrowSpeed: beast.burrowSpeed ?? 0,
            climbSpeed: beast.climbSpeed ?? 0,
            flySpeed: beast.flySpeed ?? 0,
            swimSpeed: beast.swimSpeed ?? 0,
            biomeTagsAugment: beast.biomeTagsAugment ? [...beast.biomeTagsAugment] : [],
            biomeTagsInhibit: beast.biomeTagsInhibit ? [...beast.biomeTagsInhibit] : [],
            beastTypeIds: beast.beastTypeIds ? [...beast.beastTypeIds] : [],
            // Tag this instance as owned by the current user so the player can edit it
            ownerId: authStore.user?.uid ?? null,
        }

        const created = await charactersStore.create(familiar)
        emit('chosen', created.id)
    } finally {
        isSaving.value = false
    }
}
</script>

<style scoped>
.familiar-modal-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
}

.familiar-modal-hint {
    font-size: var(--font-size-12);
    color: var(--color-text-muted);
    font-style: italic;
    margin: 0;
    text-align: center;
}

.familiar-modal-empty {
    font-size: var(--font-size-14);
    color: var(--color-text-muted);
    font-style: italic;
    padding: var(--space-lg) 0;
    text-align: center;
}

.beast-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-xs);
    max-height: 320px;
    overflow-y: auto;
}

.beast-row {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    padding: var(--space-sm) var(--space-md);
    background: var(--color-bg-primary);
    border: 1px solid var(--color-border-primary);
    border-radius: var(--radius-5);
    cursor: pointer;
    text-align: left;
    transition: border-color var(--transition-fast), background var(--transition-fast);
    font-family: inherit;
    color: var(--color-text-primary);
}

.beast-row:hover {
    background: var(--overlay-white-subtle);
    border-color: var(--color-accent-purple, #a855f7);
}

.beast-row--selected {
    border-color: var(--color-accent-purple, #a855f7);
    background: var(--overlay-white-subtle);
}

.beast-row__art {
    width: 36px;
    height: 36px;
    flex-shrink: 0;
    border-radius: var(--radius-5);
    overflow: hidden;
    background: var(--color-bg-secondary);
    display: flex;
    align-items: center;
    justify-content: center;
}

.beast-row__img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.beast-row__placeholder-icon {
    width: 20px;
    height: 20px;
    color: var(--color-text-muted);
}

.beast-row__name {
    flex: 1;
    font-size: var(--font-size-14);
    font-weight: var(--font-weight-medium);
}

.beast-row__challenge {
    width: 26px;
    height: 26px;
    flex-shrink: 0;
    border-radius: var(--radius-full);
    background: var(--color-danger-hover);
    color: var(--color-white);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--font-size-16);
    font-weight: var(--font-weight-bold);
    box-shadow: var(--shadow-sm);
    border: 2px solid var(--color-gray-dark);
}

.beast-row__check {
    width: 18px;
    height: 18px;
    color: var(--color-accent-purple, #a855f7);
    flex-shrink: 0;
}
</style>
