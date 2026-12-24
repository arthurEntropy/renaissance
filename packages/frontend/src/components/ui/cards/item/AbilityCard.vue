<template>
  <base-card v-bind="$attrs" :item="ability" :metaInfo="traitOrMp" :collapsed="collapsed" :editable="editable"
    :magical-badge-label="abilityBadgeLabel"
    @edit="$emit('edit', ability)" :collapsible="collapsible" @update:collapsed="$emit('update:collapsed', $event)"
    @roll-link="handleRollLinkWithBiome" :itemType="ItemType.ABILITY"
    :class="[$attrs.class, biomeLinkClass, { 'ability-card--active': isAbilityActive, 'ability-card--with-difficulty': isShowingDifficulty }]"
    :show-source="false" @mouseenter="onCardMouseEnter" @mouseleave="cardPreview.scheduleHide()"
    @mousedown="onCardMouseDown" :has-description-slot-content="hasDescriptionSlotContent"
    @send-to-chat="handleSendToChat">

    <!-- XP badge positioned relative to main description when character owns any improvements OR when improvements are expanded -->
    <template #description-badge>
      <BadgeDisplay v-if="xpBadgeVisible && (characterOwnsAnyImprovements || showImprovements)" type="xp"
        :value="ability.xpCost ?? null" :is-owned="characterHasBaseAbility" :asImprovementBadge="true"
        :is-interactive="badgeIsInteractive" :force-active="badgeForceActive" :hidden-by-default="badgeHiddenByDefault"
        @toggle="handleBaseAbilityToggle" />
    </template>

    <!-- Successes section (appears after description) -->
    <template #after-description>
      <SuccessesSection v-if="ability.successes" :successes="ability.successes" :is-expanded="showSuccesses"
        @update:isExpanded="toggleSuccesses" @roll-link="$emit('roll-link', $event)" />
    </template>

    <!-- Ability improvements -->
    <template #mechanics>
      <ImprovementsSection :item="ability" :item-type="'abilities'" :character="character"
        :show-improvement-toggle="showImprovementToggle" :show-improvements="showImprovements"
        @toggle-improvement="handleImprovementToggle" @roll-link="$emit('roll-link', $event)" />
    </template>

    <!-- Action buttons -->
    <template #buttons>
      <!-- Show improvements toggle button only if not all improvements are owned -->
      <button v-if="hasImprovements && !characterOwnsAllImprovements" class="bottom-buttons improvements-toggle-button"
        @click.stop="toggleImprovements" :title="showImprovements ? 'Hide improvements' : 'Show improvements'">
        <ChevronUpIcon v-if="showImprovements" class="chevron-icon" />
        <ChevronDownIcon v-else class="chevron-icon" />
      </button>
    </template>

    <!-- Overlay badges - Show XP badge at card level when character owns no improvements AND improvements are collapsed -->
    <!-- Also shown (hidden until card hover) for no-cost items when a character context is present -->
    <template #badges>
      <BadgeDisplay v-if="!collapsed && xpBadgeVisible && !characterOwnsAnyImprovements && !showImprovements" type="xp"
        :value="ability.xpCost ?? null" :is-owned="characterHasBaseAbility" :is-interactive="badgeIsInteractive"
        :force-active="badgeForceActive" :hidden-by-default="badgeHiddenByDefault" @toggle="handleBaseAbilityToggle" />

      <!-- Difficulty badge for abilities that set a difficulty -->
      <DifficultyBadge v-if="isShowingDifficulty" :value="abilityDifficulty" :readonly="!difficultyEditable"
        @update:value="handleDifficultyUpdate" />
    </template>

    <!-- Activate / Deactivate FAB: shares the admin-buttons row with edit/delete FABs -->
    <template #admin-actions>
      <FloatingActionButton v-if="duplicatable" :variant="FAB_TYPES.DUPLICATE" :size="FAB_SIZES.SMALL"
        :visibility="FAB_VISIBILITIES.ON_HOVER" @click.stop="handleDuplicate" />
      <FloatingActionButton v-if="character && ability.canBeActive"
        :variant="isAbilityActive ? FAB_TYPES.DEACTIVATE : FAB_TYPES.ACTIVATE" :size="FAB_SIZES.SMALL"
        :visibility="FAB_VISIBILITIES.ON_HOVER" @click.stop="handleActivateToggle" />
    </template>
  </base-card>

  <!-- Confirm Purchase modal: shown when adding an ability to a character -->
  <ConfirmPurchaseModal v-if="showConfirmModal" item-type="ability" :item-name="ability.name"
    :cost="ability.xpCost ?? null" :character="character" :character-balance="character?.xp ?? 0" currency-label="XP"
    @confirm-spend="confirmAddWithSpend" @confirm-free="confirmAddFree" @close="showConfirmModal = false" />

  <!-- Confirm Removal modal: shown when removing an ability from a character -->
  <ConfirmRemovalModal v-if="showConfirmRemovalModal" :item-name="ability.name" :cost="ability.xpCost ?? null" :character="character"
    :character-balance="character?.xp ?? 0" currency-label="XP" @confirm-refund="confirmRemoveWithRefund"
    @confirm-no-refund="confirmRemoveNoRefund" @close="showConfirmRemovalModal = false" />
</template>

<script setup>
import { computed, ref } from 'vue'
import { ChevronUpIcon, ChevronDownIcon } from '@heroicons/vue/24/outline'

defineOptions({ inheritAttrs: false })
import { useCardPreview } from '@/composables/useCardPreview'
import { useImprovements } from '@/composables/useImprovements'
import { useAbilitiesStore } from '@/stores/abilitiesStore'
import { useActionCostsStore } from '@/stores/actionCostsStore'
import { useCharactersStore } from '@/stores/charactersStore'
import { useBiomeStore } from '@/stores/biomeStore'
import FloatingActionButton from '@/components/ui/buttons/FloatingActionButton.vue'
import { FAB_TYPES, FAB_SIZES, FAB_VISIBILITIES } from '@/constants/fab'
import BaseCard from '@/components/ui/cards/item/BaseCard.vue'
import BadgeDisplay from '@/components/ui/cards/item/BadgeDisplay.vue'
import DifficultyBadge from '@/components/ui/cards/item/DifficultyBadge.vue'
import ImprovementsSection from '@/components/ui/cards/item/ImprovementsSection.vue'
import SuccessesSection from '@/components/ui/cards/item/SuccessesSection.vue'
import ConfirmPurchaseModal from '@/components/ui/modals/ConfirmPurchaseModal.vue'
import ConfirmRemovalModal from '@/components/ui/modals/ConfirmRemovalModal.vue'
import CharacterService from '@/services/entities/characterService'
import { scheduleStatsRefund } from '@/composables/useCharacterStatWatchers'
import { ItemType } from '@shared/constants/itemTypes'
import { useRollsStore } from '@/stores/rollsStore'

const props = defineProps({
  ability: {
    type: Object,
    required: true,
  },
  editable: {
    type: Boolean,
    default: false,
  },
  duplicatable: {
    type: Boolean,
    default: false,
  },
  collapsed: {
    type: Boolean,
    default: false
  },
  collapsible: {
    type: Boolean,
    default: false,
  },
  showXpBadge: {
    type: Boolean,
    default: true,
  },
  showActionButtons: {
    type: Boolean,
    default: false,
  },
  // Props for improvement management
  character: {
    type: Object,
    default: null
  },
  showImprovementToggle: {
    type: Boolean,
    default: false
  },
  showImprovements: {
    type: Boolean,
    default: false
  },
  // Props for successes management
  showSuccesses: {
    type: Boolean,
    default: false
  },
  showDifficultyBadge: {
    type: Boolean,
    default: true,
  },
  // When true, the DifficultyBadge allows editing. Should only be true in EquipmentTable/AbilitiesTable.
  difficultyEditable: {
    type: Boolean,
    default: false,
  },
  // null = uncontrolled (original hover/click behaviour outside a table context)
  // true/false = controlled by the table (edit mode vs display mode)
  editMode: {
    default: null
  },
  // When true, the badge always shows its cost/owned state but is never
  // interactive (no +Add / -Remove on hover). Used in preview overlays.
  readonlyBadge: {
    type: Boolean,
    default: false
  },
})

const emit = defineEmits(['edit', 'duplicate', 'update', 'update:collapsed', 'update:showImprovements', 'update:showSuccesses', 'height-changed', 'roll-link', 'activate', 'deactivate'])

const cardPreview = useCardPreview()

// Difficulty badge
const isShowingDifficulty = computed(() => !!props.ability.hasDifficulty)

const hasDescriptionSlotContent = computed(() => (props.ability.successes?.length ?? 0) > 0)

const characterAbilityEntry = computed(() =>
  props.character?.abilities?.find(a => a.id === props.ability.id) ?? null
)

const abilityDifficulty = computed(() => characterAbilityEntry.value?.difficulty ?? null)

function handleDifficultyUpdate(newValue) {
  if (!characterAbilityEntry.value) return
  const updatedCharacter = CharacterService.updateItem(
    props.character,
    'abilities',
    props.ability.id,
    { difficulty: newValue },
  )
  if (updatedCharacter) {
    emit('update', updatedCharacter)
  }
}

function onCardMouseEnter(event) {
  if (props.collapsed && props.collapsible) {
    cardPreview.showAbilityPreview(props.ability, event.currentTarget)
  }
}

function onCardMouseDown() {
  if (props.collapsible) {
    cardPreview.startDragIntent({ expandCooldown: props.collapsed ? 800 : 0 })
  }
}

// Item improvements composable
const { toggleImprovement, getCharacterImprovements } = useImprovements('abilities')

// Stores
const abilitiesStore = useAbilitiesStore()
const actionTypesStore = useActionCostsStore()
const charactersStore = useCharactersStore()
const biomeStore = useBiomeStore()

// Computed properties
const traitOrMp = computed(() => {
  const parts = []
  if (props.ability.actionCost) {
    const abilityType = actionTypesStore.getById(props.ability.actionCost)
    if (abilityType) {
      parts.push(abilityType.name.toLowerCase())
    }
  }
  if (props.ability.mpCost) parts.push(`${props.ability.mpCost} MP`)
  return parts.join(', ')
})

const abilityBadgeLabel = computed(() => {
  if (props.ability.isCurse) return 'CURSE'
  if (props.ability.isCharm) return 'CHARM'
  return 'SPELL'
})

const characterHasBaseAbility = computed(() => {
  // Use prop if provided, otherwise fall back to store's selected character
  const char = props.character || charactersStore.selectedCharacter
  if (!char || !Array.isArray(char.abilities)) return false

  return char.abilities.some(abilityObj => abilityObj.id === props.ability.id)
})

const shouldShowBaseXpBadge = computed(() => {
  return props.showXpBadge && !!props.ability.xpCost
})

// Show the XP badge when there's a cost, OR when a character context is present and
// either the table is in edit mode, the card is expanded, or the character doesn't own the ability yet.
const xpBadgeVisible = computed(() =>
  shouldShowBaseXpBadge.value || (!!props.character && (props.editMode === true || !props.collapsed || !characterHasBaseAbility.value))
)

// In uncontrolled mode (editMode===null) preserve original behaviour: interactive whenever a
// character is present. In controlled mode: interactive when in edit mode OR when the card is
// expanded (so the badge responds on hover regardless of edit mode).
const badgeIsInteractive = computed(() => {
  if (props.readonlyBadge) return false
  if (props.editMode !== null && !props.collapsed && !!props.character) return true
  if (props.editMode === null) return !!props.character
  return props.editMode && !!props.character
})

// Force the badge into its "action" state (show "-Remove"/"+Add" without needing to hover)
const badgeForceActive = computed(() => props.editMode === true)

// Hiding logic:
// - Edit mode: hide only free unowned badges
// - Expanded with character (display/uncontrolled mode): always hidden at rest (show on card hover)
// - Display mode collapsed: hide everything by default
// - Uncontrolled mode: original logic
const badgeHiddenByDefault = computed(() => {
  if (props.editMode === true) return !shouldShowBaseXpBadge.value && !characterHasBaseAbility.value
  if (props.editMode !== null && !props.collapsed && !!props.character) return true
  if (props.editMode === false) return true
  return !shouldShowBaseXpBadge.value && !characterHasBaseAbility.value
})

const biomeDiceMod = computed(() => {
  const augment = (props.ability.biomeTagsAugment || []).filter(t => biomeStore.activeTags.has(t)).length
  const inhibit = (props.ability.biomeTagsInhibit || []).filter(t => biomeStore.activeTags.has(t)).length
  return augment - inhibit
})

// CSS class applied to the card to recolor roll links based on net biome modifier
const biomeLinkClass = computed(() => {
  if (biomeDiceMod.value > 0) return 'biome-links-positive'
  if (biomeDiceMod.value < 0) return 'biome-links-negative'
  return null
})

// Intercept roll-link events and enrich with biome dice modifier and ability name
function handleRollLinkWithBiome(rollData) {
  emit('roll-link', {
    ...rollData,
    biomeDiceMod: biomeDiceMod.value,
    abilityName: props.ability.name,
  })
}

const characterOwnsAnyImprovements = computed(() => {
  if (!props.character || !hasImprovements.value) return false
  const ownedImprovements = getCharacterImprovements(props.character, props.ability.id)
  return ownedImprovements.length > 0
})

const characterOwnsAllImprovements = computed(() => {
  if (!props.character || !hasImprovements.value) return false
  const ownedImprovements = getCharacterImprovements(props.character, props.ability.id)
  return ownedImprovements.length === props.ability.improvements.length
})

// Methods
const toggleImprovements = () => {
  emit('update:showImprovements', !props.showImprovements)
  emit('height-changed')
}

const toggleSuccesses = () => {
  emit('update:showSuccesses', !props.showSuccesses)
  emit('height-changed')
}

// Computed properties for button display
const hasImprovements = computed(() => {
  return props.ability.improvements && props.ability.improvements.length > 0
})

const handleImprovementToggle = (improvementId) => {
  if (!props.character || !improvementId) return

  const updatedCharacter = toggleImprovement(props.character, props.ability.id, improvementId)
  emit('update', updatedCharacter)
}

const handleBaseAbilityToggle = () => {
  if (!props.character) return

  if (characterHasBaseAbility.value) {
    // Remove: show confirmation modal
    showConfirmRemovalModal.value = true
  } else {
    // Add: show confirmation modal
    showConfirmModal.value = true
  }
}

const showConfirmModal = ref(false)
const showConfirmRemovalModal = ref(false)

function doRemove(refundXp = false) {
  const abilityIndex = props.character.abilities.findIndex(a => a.id === props.ability.id)
  if (abilityIndex === -1) return
  const updatedCharacter = CharacterService.removeItem(props.character, 'abilities', abilityIndex)
  if (!updatedCharacter) return
  const xpCost = props.ability.xpCost ?? 0
  if (refundXp && xpCost > 0) {
    scheduleStatsRefund(props.character, { xp: xpCost })
  }
  const withRefund = refundXp && xpCost > 0
    ? { ...updatedCharacter, xp: (updatedCharacter.xp ?? 0) + xpCost }
    : updatedCharacter
  emit('update', withRefund)
}

function confirmRemoveWithRefund() {
  doRemove(true)
}

function confirmRemoveNoRefund() {
  doRemove(false)
}

function confirmAddWithSpend() {
  const updatedCharacter = CharacterService.addAbilityToCharacter(props.character, props.ability)
  if (!updatedCharacter) return
  const xpCost = props.ability.xpCost ?? 0
  const deducted = xpCost > 0
    ? { ...updatedCharacter, xp: Math.max(0, (updatedCharacter.xp ?? 0) - xpCost) }
    : updatedCharacter
  emit('update', deducted)
}

function confirmAddFree() {
  const updatedCharacter = CharacterService.addAbilityToCharacter(props.character, props.ability)
  if (updatedCharacter) emit('update', updatedCharacter)
}

// Activation state
const isAbilityActive = computed(() => characterAbilityEntry.value?.isActive ?? false)

function handleActivateToggle() {
  if (!props.character) return
  if (isAbilityActive.value) {
    emit('deactivate', props.ability.id)
  } else {
    emit('activate', props.ability.id)
  }
}

function handleSendToChat() {
  if (!props.character) return
  const rollsStore = useRollsStore()
  rollsStore.sendChatLink(props.ability.name, props.character)
}

async function handleDuplicate() {
  try {
    const duplicateData = { ...props.ability }
    delete duplicateData.id
    duplicateData.name = `${duplicateData.name} (Copy)`
    const newAbility = await abilitiesStore.create(duplicateData)
    emit('duplicate', newAbility)
  } catch (error) {
    console.error('Error duplicating ability:', error)
  }
}
</script>

<style scoped>
@import '@/styles/design-tokens.css';

.bottom-buttons {
  position: absolute;
  bottom: -10px;
  background: none;
  border: none;
  color: var(--color-gray-light);
  font-size: var(--font-size-16);
  cursor: pointer;
  padding: var(--space-xs);
  transition: text-shadow var(--transition-normal);
}

.bottom-buttons:hover {
  text-shadow: var(--glow-sm);
}

.send-to-chat-button {
  right: -1px;
}

.improvements-toggle-button {
  left: 50%;
  transform: translateX(-50%);
  bottom: -10px;
  background: var(--color-primary);
  color: var(--color-black);
  font-size: var(--font-size-10);
  font-weight: var(--font-weight-bold);
  border-top-right-radius: var(--radius-10);
  border-top-left-radius: var(--radius-10);
  padding: 2px var(--space-lg) 0 var(--space-lg);
  cursor: pointer;
  transition: var(--transition-color-bg);
  z-index: var(--z-interactive);
  pointer-events: auto;
}

.improvements-toggle-button:hover {
  background: var(--color-accent-gold);
}

/* Dynamic roll-link color based on net biome modifier */
.biome-links-positive :deep(.roll-link) {
  color: var(--color-success);
}

.biome-links-positive :deep(.roll-link:hover) {
  color: var(--color-success-hover);
}

.biome-links-negative :deep(.roll-link) {
  color: var(--color-danger);
}

.biome-links-negative :deep(.roll-link:hover) {
  color: var(--color-danger-hover);
}

.chevron-icon {
  width: 16px;
  height: 16px;
  stroke-width: 2.5;
}

/* Shift admin FABs to just right of the centered difficulty badge (badge is 26px wide, centered) */
.ability-card--with-difficulty :deep(.admin-buttons) {
  left: calc(50% + 20px + var(--space-xs));
  transform: none;
}
</style>
