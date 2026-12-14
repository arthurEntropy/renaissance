<template>
  <div class="concepts-view">
    <div v-if="isAdmin && props.showAddButton && !props.showFilterBar && !showConceptDetail"
      class="concepts-view-actions">
      <FloatingActionButton :variant="FAB_TYPES.ADD" :visibility="FAB_VISIBILITIES.ALWAYS" @click="createConcept" />
    </div>

    <!-- Filter Bar: hidden when concept detail is open -->
    <FilterBar v-if="props.showFilterBar" v-show="!showConceptDetail" v-model:searchQuery="searchQuery"
      v-model:selectedTags="expansionTags" :tag-groups="tagGroups" :multiselect="false"
      :show-add-button="isAdmin && props.showAddButton" :search-placeholder="searchPlaceholder"
      tag-search-placeholder="Filter by expansion..." @add="createConcept" />

    <!-- Selection Cards: hidden when concept detail is open, or while expansion data is loading -->
    <GroupedMasonryGrid v-if="groupedConcepts && !showConceptDetail && conceptsVisible" class="concept-groups"
      :grouped-items="groupedConcepts" :gap="0" :persistence-key="`${storageKey}-groups`">
      <template #default="{ item }">
        <ConceptCard :concept="item" :sources="sources" :expansions="expansionStore.items"
          @select="openConceptDetail" />
      </template>
    </GroupedMasonryGrid>
    <div v-else v-show="!showConceptDetail && conceptsVisible" class="concept-cards-container"
      :class="{ 'concept-cards-container--empty': isEmptyStateVisible }">
      <ConceptCard v-for="concept in filteredConcepts" :key="concept.id" :concept="concept" :sources="sources"
        :expansions="expansionStore.items" @select="openConceptDetail" />
      <!-- Empty state: shown when logged in, no filters active, and no concepts to display -->
      <div v-if="isEmptyStateVisible" class="empty-state-cta-wrapper">
        <ActionButton :variant="ACTION_BUTTON_VARIANTS.PRIMARY" :text="props.emptyStateLabel" @click="createConcept" />
      </div>
    </div>

    <!-- Detail / Character Sheet with Navigation Controls -->
    <NavigationControls v-if="showConceptDetail" :has-previous="hasPreviousConcept" :has-next="hasNextConcept"
      @navigate="navigateConcept">

      <!-- Character Sheet Modal -->
      <CharacterSheetModal v-if="modalComponent === 'CharacterSheetModal'" :key="`character-${props.selectedItem?.id}`"
        @close="closeConceptDetail" />

      <!-- Concept Detail -->
      <ConceptDetail v-else :key="`concept-${props.selectedItem?.id}`" :editable="isAdmin"
        @close="closeConceptDetail" />
    </NavigationControls>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useExpansionsStore } from '@/stores/expansionsStore'
import { useSourcesStore } from '@/stores/sourcesStore'
import { useAuthStore } from '@/stores/authStore'
import { useFilterPersistence } from '@/composables/useFilterPersistence'
import { createSlug, findConceptBySlug, getBasePath } from '@/utils/urlHelpers'
import ConceptCard from '@/components/ui/cards/concept/ConceptCard.vue'
import GroupedMasonryGrid from '@/components/ui/layouts/GroupedMasonryGrid.vue'
import FilterBar from '@/components/ui/FilterBar.vue'
import FloatingActionButton from '@/components/ui/buttons/FloatingActionButton.vue'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import NavigationControls from '@/components/ui/NavigationControls.vue'
import ConceptDetail from '@/components/features/conceptDetail/ConceptDetail.vue'
import CharacterSheetModal from '@/components/features/characterSheet/CharacterSheet.vue'
import { FAB_TYPES, FAB_VISIBILITIES } from '@/constants/fab'
import { ACTION_BUTTON_VARIANTS } from '@/constants/actionButton'

// Props
const props = defineProps({
  concepts: {
    type: Array,
    default: () => [],
  },
  selectedItem: {
    type: Object,
    default: null,
  },
  storageKey: {
    type: String,
    required: true,
  },
  stickySelection: {
    type: Boolean,
    default: false,
  },
  showExpansionFilter: {
    type: Boolean,
    default: true,
  },
  modalComponent: {
    type: String,
    default: 'ConceptDetail',
  },
  showFilterBar: {
    type: Boolean,
    default: true,
  },
  showAddButton: {
    type: Boolean,
    default: true,
  },
  useExternalModal: {
    type: Boolean,
    default: false,
  },
  emptyStateLabel: {
    type: String,
    default: null,
  },
  groupedConcepts: {
    type: Array,
    default: null,
  },
})

const emit = defineEmits(['select', 'deselect', 'create'])

const expansionStore = useExpansionsStore()
const sourcesStore = useSourcesStore()
const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
const sources = sourcesStore.sources

// Check if user is admin
const isAdmin = computed(() => authStore.isAdmin)

// Filter configuration
const searchPlaceholder = 'Search...'
const tagGroups = computed(() => {
  if (!props.showExpansionFilter) return []
  const items = expansionStore.items || []
  if (!items.length) return []
  return [{ label: 'Expansions', items }]
})

const showConceptDetail = ref(false)
const searchQuery = ref('')
const expansionFilter = ref('')
// Prevents showing concept cards until expansion visibility data is ready.
// Without this, concepts briefly flash unfiltered before expansions load.
const conceptsVisible = ref(false)

// Bridge: FilterBar works with arrays; persistence stores a single string
const expansionTags = computed({
  get: () => expansionFilter.value ? [expansionFilter.value] : [],
  set: (tags) => { expansionFilter.value = tags[0] || '' },
})

// Filter persistence
useFilterPersistence(
  props.storageKey,
  {
    searchQuery,
    expansionFilter
  }
)

const currentIndex = computed(() => {
  if (!props.selectedItem) return -1;
  return filteredConcepts.value.findIndex(c => c.id === props.selectedItem.id);
})

const hasPreviousConcept = computed(() => currentIndex.value > 0)

const hasNextConcept = computed(() => {
  const index = currentIndex.value;
  return index >= 0 && index < filteredConcepts.value.length - 1;
})

const filteredConcepts = computed(() => {
  let filtered = props.concepts

  // Apply search query filter
  if (searchQuery.value) {
    const query = searchQuery.value.toLowerCase()
    filtered = filtered.filter((concept) =>
      concept.name?.toLowerCase().includes(query) ||
      concept.description?.toLowerCase().includes(query)
    )
  }

  // Apply expansion filter
  if (expansionFilter.value) {
    filtered = filtered.filter((concept) => concept.expansion === expansionFilter.value)
  }

  // Concepts are already sorted by conceptsStore
  return filtered
})

const isEmptyStateVisible = computed(() => {
  return Boolean(
    props.emptyStateLabel &&
    !filteredConcepts.value.length &&
    !searchQuery.value &&
    !expansionFilter.value &&
    authStore.isAuthenticated
  )
})

const updateConceptUrl = (conceptName) => {
  const slug = createSlug(conceptName)
  if (route.params.id !== slug) {
    const basePath = getBasePath(route.path)
    router.push(`${basePath}/${slug}`)
  }
}

const createConcept = () => {
  emit('create')
  showConceptDetail.value = true
  nextTick(() => window.scrollTo(0, 0))
}

const openConceptDetail = (concept) => {
  emit('select', concept)
  nextTick(() => window.scrollTo(0, 0))
  if (props.useExternalModal) return
  showConceptDetail.value = true
  updateConceptUrl(concept.name)
}

const navigateConcept = (direction) => {
  const index = currentIndex.value;
  if (index === -1) return;

  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= filteredConcepts.value.length) return;

  const newConcept = filteredConcepts.value[newIndex];

  emit('select', newConcept)
  updateConceptUrl(newConcept.name)
  window.scrollTo(0, 0)
}

const closeConceptDetail = () => {
  // Emit deselect event (unless sticky selection)
  // Character selections remain "sticky" for active gameplay session
  if (!props.stickySelection) {
    emit('deselect')
  }
  showConceptDetail.value = false

  // Return to base route without ID (only if currently on a detail route)
  if (route.params.id) {
    const basePath = getBasePath(route.path)
    router.push(basePath)
  }
}

const handleKeyNavigation = (event) => {
  if (!showConceptDetail.value) return;

  // Ignore key events when focused on input fields
  if (event.target.tagName === 'INPUT' ||
    event.target.tagName === 'TEXTAREA' ||
    event.target.isContentEditable) {
    return;
  }
  // Supporting arrow key navigation and Escape key to close
  switch (event.key) {
    case 'ArrowLeft':
      if (hasPreviousConcept.value) {
        navigateConcept(-1);
      }
      break;
    case 'ArrowRight':
      if (hasNextConcept.value) {
        navigateConcept(1);
      }
      break;
    case 'Escape':
      closeConceptDetail();
      break;
  }
}

onMounted(async () => {
  try {
    await expansionStore.fetch()
    // Reveal concept cards only after expansions are loaded so the filter
    // is applied from the very first render (no unfiltered flash).
    conceptsVisible.value = true
    window.addEventListener('keydown', handleKeyNavigation);

    // Auto-open concept if URL has an ID param
    if (route.params.id) {
      const conceptToOpen = findConceptBySlug(props.concepts, route.params.id)
      if (conceptToOpen) {
        openConceptDetail(conceptToOpen)
      } else if (props.useExternalModal && props.selectedItem) {
        // No matching concept in the list, but an external modal manages its own
        // selection (e.g. a beastInstance opened from another sheet). Just reveal
        // the panel so the external modal can render its pre-selected character.
        showConceptDetail.value = true
      }
    }
    // If sticky selection is enabled and there's already a selected item,
    // automatically open it (e.g., character sheet for active gameplay).
    // Skip when useExternalModal is true — the external modal manages its own open state,
    // so auto-opening here would reopen the sheet immediately after the user dismissed it.
    else if (props.stickySelection && props.selectedItem && !props.useExternalModal) {
      const concept = props.concepts.find(c => c.id === props.selectedItem.id)
      if (concept) {
        openConceptDetail(concept)
      }
    }
  } catch (error) {
    console.error('Error initializing ConceptsLayout:', error);
  }
})

// Watch for route changes (browser back/forward)
watch(() => route.params.id, (newId, oldId) => {
  if (newId !== oldId) {
    if (newId) {
      nextTick(() => window.scrollTo(0, 0))
      const conceptToOpen = findConceptBySlug(props.concepts, newId)
      if (conceptToOpen) {
        emit('select', conceptToOpen)
        showConceptDetail.value = true
      } else if (props.useExternalModal) {
        // No matching concept — allow the external modal to show its
        // pre-selected character (e.g. a beastInstance).
        showConceptDetail.value = true
      }
    } else {
      // No ID in route, close the modal
      if (!props.stickySelection) {
        emit('deselect')
      }
      showConceptDetail.value = false
    }
  }
})

// Watch for concepts to be loaded and open detail if URL has ID param or sticky selection
watch(() => props.concepts, (newConcepts) => {
  if (newConcepts.length > 0 && !showConceptDetail.value) {
    if (route.params.id) {
      const conceptToOpen = findConceptBySlug(newConcepts, route.params.id)
      if (conceptToOpen) {
        openConceptDetail(conceptToOpen)
      } else if (props.useExternalModal && props.selectedItem) {
        // External modal with a pre-selected character that isn't in the list.
        showConceptDetail.value = true
      }
    } else if (props.stickySelection && props.selectedItem && !props.useExternalModal) {
      const concept = newConcepts.find(c => c.id === props.selectedItem.id)
      if (concept) openConceptDetail(concept)
    }
  }
}, { immediate: true })

// Auto-open when a sticky-selected item is set after concepts are already loaded
watch(() => props.selectedItem, (newItem) => {
  if (props.stickySelection && newItem && !showConceptDetail.value && props.concepts.length > 0 && !props.useExternalModal) {
    const concept = props.concepts.find(c => c.id === newItem.id)
    if (concept) openConceptDetail(concept)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeyNavigation);
})
</script>

<style scoped>
.concepts-view {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 90%;
  margin: 0 auto;
}

.concepts-view-actions {
  position: fixed;
  top: var(--nav-height) + var(--space-sm);
  right: var(--space-lg);
  z-index: var(--z-interactive);
}

.concept-cards-container {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  width: 100%;
  padding-bottom: 50px;
}

.concept-cards-container--empty {
  flex-wrap: nowrap;
  align-items: center;
  min-height: 50vh;
  padding-bottom: 0;
}

.concept-groups {
  --card-width: calc(200px + var(--space-xl) + var(--space-xl) + var(--space-md) + var(--space-md));
}

.empty-state-cta-wrapper {
  width: 100%;
  display: flex;
  justify-content: center;
}

@media (max-width: 1023px) {
  .concept-groups {
    --card-width: 100%;
  }

  .concept-cards-container :deep(.concept-card),
  .concept-groups :deep(.concept-card) {
    box-sizing: border-box;
    width: calc(100% - 2 * var(--space-lg));
    margin-left: auto;
    margin-right: auto;
  }

  .concept-cards-container :deep(.concept-card-image),
  .concept-groups :deep(.concept-card-image) {
    height: auto;
    aspect-ratio: 1;
    margin-bottom: 4%;
  }
}
</style>
