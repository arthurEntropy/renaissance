<template>
  <div class="card-print-workspace">
    <FilterBar v-model:searchQuery="searchQuery" v-model:selectedTags="tagFilters" v-model:groupBy="groupBy"
      v-model:orderBy="sortOption" v-model:viewMode="viewMode" :show-view-toggle="true" :view-options="viewOptions"
      :tag-groups="tagGroups" :tag-picker-mode="tagPickerMode" :multiselect="tagMultiselect"
      :group-options="groupOptions" :order-options="sortOptions" :tag-search-placeholder="tagSearchPlaceholder"
      :stats="filterStats" search-placeholder="Search..." :show-add-button="false">
      <template #additional-filters>
        <slot name="additional-filters" />
      </template>
      <template #actions>
        <a class="printing-proxies-link" href="https://www.printingproxies.com/card-printing/" target="_blank"
          rel="noopener noreferrer">Open custom uploader</a>
      </template>
    </FilterBar>

    <CardPrintSettingsControls />

    <section class="print-workspace-toolbar">
      <div class="selection-actions">
        <ActionButton variant="neutral" size="small" text="Select all" @click="selectAll" />
        <ActionButton variant="neutral" size="small" text="Clear" @click="clearSelection" />
        <ActionButton :variant="problemsOnly ? 'primary' : 'neutral'" size="small" text="Problem cards"
          @click="problemsOnly = !problemsOnly" />
      </div>
      <div class="pagination-info">
        <span v-if="isCalculating">Calculating {{ calculationProgress }}/{{ models.length }}</span>
        <span v-else>{{ selectedModelCount }} selected ·
          {{ fullLayouts ? stats.totalSides + oneSidedBackCount : 'stats pending' }}</span>
      </div>
      <ActionButton variant="primary" size="small"
        :text="isExporting ? exportLabel : 'Download selected ZIP'"
        :disabled="isCalculating || isExporting || !selectedModelCount || !settingsStore.hasLoaded"
        @click="downloadZip" />
      <ActionButton variant="neutral" size="small"
        :text="isCalculatingAll ? 'Refreshing stats...' : 'Refresh all stats'"
        :disabled="isCalculating || isCalculatingAll || isExporting"
        @click="calculateAllLayouts" />
    </section>

    <section class="print-workspace-stats" aria-label="Card layout statistics">
      <span>1 side <strong>{{ stats.one }}</strong></span>
      <span>2 sides <strong>{{ stats.two }}</strong></span>
      <span>3+ sides <strong>{{ stats.many }}</strong></span>
      <span>Font range <strong>{{ fontRange }}</strong></span>
      <span>Item backs <strong>{{ oneSidedBackCount }}</strong></span>
      <span v-if="!fullLayouts" class="stats-note">Calculated previews only</span>
    </section>

    <p v-if="layoutError" class="print-workspace-alert">{{ layoutError }}</p>
    <p v-if="exportError" class="print-workspace-alert">{{ exportError }}</p>

    <div v-if="visibleLayouts.length" class="print-preview-grid">
      <CardPrintPreviewPair v-for="layout in visibleLayouts" :key="layout.id" :layout="layout"
        :settings="draftSettings" :selected="isSelected(layout.id)"
        @select="setSelected(layout.id, $event)"
        @side-font-size="(sideIndex, fontSize) => updatePrintFontSize(layout.id, sideIndex, fontSize)"
        @edit="editItem(layout.id)"
        @download="(index, node) => downloadSide(layout, index, node)" />
    </div>
    <p v-else-if="!isCalculating" class="empty-message">No printable cards match the current view.</p>

    <div ref="lazyLoadSentinel" class="print-preview-sentinel" aria-hidden="true">
      <span v-if="previewLimit < models.length">Load more as you scroll</span>
    </div>

    <div v-if="exportStageActive && activeExportEntry" ref="exportStage"
      class="print-export-stage" aria-hidden="true">
      <PrintableCardSide :key="`${activeExportEntry.layout.id}:${activeExportEntry.index}`"
        :model="activeExportEntry.layout" :blocks="activeExportEntry.side.blocks" :kind="activeExportEntry.kind"
        :side-index="activeExportEntry.index"
        :side-count="activeExportEntry.layout.sides.length + (activeExportEntry.layout.sides.length % 2)"
        :settings="activeExportSettings" :font-size="activeExportEntry.side.fontSize ?? activeExportEntry.layout.fontSize" />
    </div>
    <slot name="modals" />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { normalizeCardPrintFontSize, normalizeCardPrintFontSizes } from '@shared/types'
import FilterBar from '@/components/ui/FilterBar.vue'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import CardPrintSettingsControls from './CardPrintSettingsControls.vue'
import CardPrintPreviewPair from './CardPrintPreviewPair.vue'
import PrintableCardSide from './PrintableCardSide.vue'
import { useCardPrintSettingsStore } from '@/stores/cardPrintSettingsStore'
import { useActionCostsStore } from '@/stores/actionCostsStore'
import { useAbilitySchoolsStore } from '@/stores/abilitySchoolsStore'
import { useEquipmentTypesStore } from '@/stores/equipmentTypesStore'
import { useEquipmentSubtypesStore } from '@/stores/equipmentSubtypesStore'
import { useEquipmentGradesStore } from '@/stores/equipmentGradesStore'
import { useEquipmentRangesStore } from '@/stores/equipmentRangesStore'
import { useKeepingStore } from '@/stores/keepingStore'
import { useEngagementSuccessesStore } from '@/stores/engagementSuccessesStore'
import { useSourcesStore } from '@/stores/sourcesStore'
import { useAbilitiesStore } from '@/stores/abilitiesStore'
import { useEquipmentStore } from '@/stores/equipmentStore'
import { createAbilityPrintModel, createEquipmentPrintModel } from '@/utils/cardPrintBlocks'
import { paginatePrintModel, paginationStats } from '@/utils/cardPrintPagination'
import {
  buildCardPrintZip,
  createPrintFileName,
  createPrintFolderName,
  downloadBlob,
  renderPrintNode,
} from '@/utils/cardPrintExport'

const props = defineProps({
  items: { type: Array, default: () => [] },
  itemType: { type: String, required: true, validator: (value) => ['ability', 'equipment'].includes(value) },
  tagGroups: { type: Array, default: () => [] },
  groupOptions: { type: [Array, Object], default: () => [] },
  sortOptions: { type: [Array, Object], default: () => [] },
  tagPickerMode: { type: String, default: 'flat' },
  tagMultiselect: { type: Boolean, default: true },
  tagSearchPlaceholder: { type: String, default: 'Filter...' },
})
const emit = defineEmits(['edit'])

const searchQuery = defineModel('searchQuery', { default: '' })
const tagFilters = defineModel('tagFilters', { default: () => [] })
const groupBy = defineModel('groupBy', { default: '' })
const sortOption = defineModel('sortOption', { default: '' })
const viewMode = defineModel('viewMode', { default: 'print' })

const settingsStore = useCardPrintSettingsStore()
const { draftSettings } = storeToRefs(settingsStore)
const actionCostsStore = useActionCostsStore()
const abilitySchoolsStore = useAbilitySchoolsStore()
const equipmentTypesStore = useEquipmentTypesStore()
const equipmentSubtypesStore = useEquipmentSubtypesStore()
const equipmentGradesStore = useEquipmentGradesStore()
const equipmentRangesStore = useEquipmentRangesStore()
const keepingStore = useKeepingStore()
const engagementSuccessesStore = useEngagementSuccessesStore()
const sourcesStore = useSourcesStore()
const abilitiesStore = useAbilitiesStore()
const equipmentStore = useEquipmentStore()

const viewOptions = computed(() => props.itemType === 'equipment'
  ? [{ value: 'cards', label: 'Cards' }, { value: 'table', label: 'Table' }, { value: 'print', label: 'Print' }]
  : [{ value: 'cards', label: 'Cards' }, { value: 'print', label: 'Print' }])

const context = {
  actionCostsStore,
  abilitySchoolsStore,
  equipmentTypesStore,
  equipmentSubtypesStore,
  equipmentGradesStore,
  equipmentRangesStore,
  keepingStore,
  engagementSuccessesStore,
  sourcesStore,
}

const fontOverrides = ref(new Map())
const models = computed(() => props.items.map((item) =>
  props.itemType === 'ability'
    ? createAbilityPrintModel({
      ...item,
      printSideFontSizes: fontOverrides.value.get(item.id) ?? item.printSideFontSizes,
    }, context)
    : createEquipmentPrintModel({
      ...item,
      printSideFontSizes: fontOverrides.value.get(item.id) ?? item.printSideFontSizes,
    }, context),
))

const layouts = ref([])
const fullLayouts = ref(null)
const isCalculating = ref(false)
const isCalculatingAll = ref(false)
const calculationProgress = ref(0)
const layoutError = ref('')
const excludedIds = ref(new Set())
const problemsOnly = ref(false)
const previewLimit = ref(12)
const PREVIEW_BATCH_SIZE = 12
const lazyLoadSentinel = ref(null)
const exportStage = ref(null)
const isExporting = ref(false)
const exportStageActive = ref(false)
const exportProgress = ref({ current: 0, total: 0, cardName: '', percent: null })
const exportError = ref('')
let paginationGeneration = 0
let paginationTimer = null
let exportController = null
let previewObserver = null
const activeExportEntry = ref(null)
const activeExportSettings = ref(null)

const filterStats = computed(() => [{ label: 'Matching', value: props.items.length }])
const stats = computed(() => paginationStats(fullLayouts.value || layouts.value))
const isSelected = (id) => !excludedIds.value.has(id)
const selectedModelCount = computed(() => models.value.filter((model) => isSelected(model.id)).length)
const displayedLayouts = computed(() => problemsOnly.value
  ? layouts.value.filter((layout) => layout.warnings.length ||
    layout.sides.length > 2)
  : layouts.value)
const previewModels = computed(() => models.value.slice(0, previewLimit.value))
const visibleLayouts = computed(() => displayedLayouts.value)
const fontRange = computed(() => stats.value.minFontSize === null
  ? '—'
  : stats.value.minFontSize === stats.value.maxFontSize
    ? `${stats.value.minFontSize}px`
    : `${stats.value.minFontSize}–${stats.value.maxFontSize}px`)
const oneSidedBackCount = computed(() =>
  (fullLayouts.value || layouts.value).filter((layout) => isSelected(layout.id) && layout.sides.length % 2 === 1).length)
const exportLabel = computed(() => exportProgress.value.percent !== null
  ? `Building ZIP ${exportProgress.value.percent}%`
  : `Rendering ${exportProgress.value.current}/${exportProgress.value.total}`)

const setSelected = (id, selected) => {
  const next = new Set(excludedIds.value)
  selected ? next.delete(id) : next.add(id)
  excludedIds.value = next
}
const selectAll = () => { excludedIds.value = new Set() }
const clearSelection = () => { excludedIds.value = new Set(props.items.map((item) => item.id)) }
const saveFontTimers = new Map()
const cardPaginationTimers = new Map()
const pendingFontSaves = new Map()
const fontSavePromises = new Map()

const scheduleCardPagination = (itemId, sideFontSizes) => {
  clearTimeout(cardPaginationTimers.get(itemId))
  cardPaginationTimers.set(itemId, setTimeout(async () => {
    const model = models.value.find((candidate) => candidate.id === itemId)
    if (!model) return
    const generation = ++paginationGeneration
    try {
      const result = await paginatePrintModel(
        { ...model, printSideFontSizes: sideFontSizes },
        draftSettings.value,
      )
      if (generation !== paginationGeneration) return
      const index = layouts.value.findIndex((layout) => layout.id === itemId)
      if (index >= 0) layouts.value[index] = result
      fullLayouts.value = null
    } catch (error) {
      layoutError.value = error.message
    } finally {
      cardPaginationTimers.delete(itemId)
    }
  }, 250))
}

const updatePrintFontSize = (itemId, sideIndex, value) => {
  const fontSize = normalizeCardPrintFontSize(value)
  const current = normalizeCardPrintFontSizes(fontOverrides.value.get(itemId) ||
    layouts.value.find((layout) => layout.id === itemId)?.printSideFontSizes || [14])
  while (current.length <= sideIndex) current.push(current.at(-1) || 14)
  current[sideIndex] = fontSize
  fontOverrides.value = new Map(fontOverrides.value).set(itemId, current)
  fullLayouts.value = null
  const index = layouts.value.findIndex((layout) => layout.id === itemId)
  if (index >= 0) {
    layouts.value[index] = {
      ...layouts.value[index],
      printSideFontSizes: current,
      sides: layouts.value[index].sides.map((side, index) => ({
        ...side,
        fontSize: current[index] ?? current.at(-1) ?? 14,
      })),
    }
  }
  scheduleCardPagination(itemId, current)
  pendingFontSaves.set(itemId, current)
  clearTimeout(saveFontTimers.get(itemId))
  saveFontTimers.set(itemId, setTimeout(() => persistFontSizes(itemId), 500))
}

function persistFontSizes(itemId) {
  const values = pendingFontSaves.get(itemId)
  if (!values) return Promise.resolve()
  pendingFontSaves.delete(itemId)
  saveFontTimers.delete(itemId)
  const previousSave = fontSavePromises.get(itemId) || Promise.resolve()
  const save = previousSave.catch(() => {}).then(async () => {
    const store = props.itemType === 'ability' ? abilitiesStore : equipmentStore
    const item = store.getById(itemId)
    if (!item) return
    await store.update({
      ...item,
      printSideFontSizes: values,
    })
  }).catch((error) => {
    exportError.value = error.message
  })
  fontSavePromises.set(itemId, save)
  save.then(() => {
    if (fontSavePromises.get(itemId) === save) fontSavePromises.delete(itemId)
  })
  return save
}

const editItem = (itemId) => {
  const item = props.items.find((candidate) => candidate.id === itemId)
  if (item) emit('edit', item)
}

async function paginateModels(sourceModels, generation, settings = draftSettings.value, signal = null) {
  const results = []
  calculationProgress.value = 0
  for (const model of sourceModels) {
    if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError')
    if (generation !== paginationGeneration) return null
    results.push(await paginatePrintModel(model, settings))
    calculationProgress.value += 1
  }
  return results
}

const schedulePagination = () => {
  clearTimeout(paginationTimer)
  paginationTimer = setTimeout(async () => {
    const generation = ++paginationGeneration
    isCalculating.value = true
    isCalculatingAll.value = false
    calculationProgress.value = 0
    layoutError.value = ''
    try {
      const results = await paginateModels(previewModels.value, generation)
      if (generation === paginationGeneration) {
        layouts.value = results || []
      }
    } catch (error) {
      if (generation === paginationGeneration) {
        console.error('Card print layout failed:', error)
        layoutError.value = error.message
        layouts.value = []
      }
    } finally {
      if (generation === paginationGeneration) isCalculating.value = false
    }
  }, 120)
}

watch(draftSettings, () => {
  fullLayouts.value = null
  schedulePagination()
}, { deep: true })
watch(
  () => models.value.map(({ printSideFontSizes: _sideSizes, ...model }) =>
    JSON.stringify(model)),
  () => {
    fullLayouts.value = null
    schedulePagination()
  },
)
watch(
  () => models.value.map((model) => model.id).join(','),
  () => { previewLimit.value = PREVIEW_BATCH_SIZE },
)
watch(previewLimit, schedulePagination)

const armPreviewLazyLoad = () => {
  if (!previewObserver || !lazyLoadSentinel.value) return
  previewObserver.unobserve(lazyLoadSentinel.value)
  previewObserver.observe(lazyLoadSentinel.value)
}

watch([lazyLoadSentinel, isCalculating], async () => {
  await nextTick()
  armPreviewLazyLoad()
})

onMounted(async () => {
  const pending = [settingsStore.ensureLoaded(), abilitySchoolsStore.fetch(), sourcesStore.fetchSources()]
  if (props.itemType === 'ability') pending.push(actionCostsStore.fetch())
  else pending.push(
    equipmentTypesStore.fetch(),
    equipmentSubtypesStore.fetch(),
    equipmentGradesStore.fetch(),
    equipmentRangesStore.fetch(),
    keepingStore.fetch(),
    engagementSuccessesStore.fetch(),
  )
  try {
    await Promise.all(pending)
  } catch (error) {
    console.error('Unable to initialize card printing:', error)
    layoutError.value = error.message
  } finally {
    previewObserver = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting) ||
          isCalculating.value ||
          previewLimit.value >= models.value.length) return
        previewLimit.value = Math.min(previewLimit.value + PREVIEW_BATCH_SIZE, models.value.length)
      },
      { rootMargin: '600px' },
    )
    armPreviewLazyLoad()
    schedulePagination()
  }
})

onBeforeUnmount(() => {
  previewObserver?.disconnect()
  clearTimeout(paginationTimer)
  for (const timer of cardPaginationTimers.values()) clearTimeout(timer)
  for (const [itemId, timer] of saveFontTimers) {
    clearTimeout(timer)
    persistFontSizes(itemId).catch(() => {})
  }
  exportController?.abort()
  paginationGeneration += 1
})

const downloadSide = async (layout, index, node) => {
  if (!node) return
  try {
    const blob = await renderPrintNode(node)
    const fileSideCount = layout.sides.length + (layout.sides.length % 2)
    downloadBlob(blob, `${createPrintFolderName(layout)}-${createPrintFileName(index, fileSideCount)}`)
  } catch (error) {
    exportError.value = error.message
  }
}

const downloadZip = async () => {
  exportError.value = ''
  exportProgress.value = { current: 0, total: 0, cardName: '', percent: null }
  exportController?.abort()
  exportController = new AbortController()
  isExporting.value = true
  try {
    const settingsSnapshot = { ...draftSettings.value }
    const selectedModels = models.value.filter((model) => isSelected(model.id))
    if (!selectedModels.length) throw new Error('Select at least one card to export')
    const exportLayouts = []
    for (const model of selectedModels) {
      if (exportController.signal.aborted) throw new DOMException('Export cancelled', 'AbortError')
      exportLayouts.push(await paginatePrintModel(model, settingsSnapshot))
    }
    if (exportLayouts.length !== selectedModels.length) {
      throw new Error('Card layouts were not fully calculated')
    }
    activeExportSettings.value = settingsSnapshot
    exportStageActive.value = true
    const blob = await buildCardPrintZip({
      layouts: exportLayouts,
      getCardNode: async ({ layout, index, kind }) => {
        activeExportEntry.value = {
          layout,
          index,
          kind,
          side: kind === 'back'
            ? { blocks: [], fontSize: layout.sides.at(-1).fontSize }
            : layout.sides[index],
        }
        await nextTick()
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        return exportStage.value?.querySelector('.print-card')
      },
      signal: exportController.signal,
      onProgress: (progress) => { exportProgress.value = progress },
    })
    const date = new Date().toISOString().slice(0, 10)
    downloadBlob(blob, `renaissance-${props.itemType}-print-cards-${date}.zip`)
  } catch (error) {
    if (error.name !== 'AbortError') {
      console.error('Card print export failed:', error)
      exportError.value = error.message
    }
  } finally {
    exportStageActive.value = false
    activeExportEntry.value = null
    activeExportSettings.value = null
    isExporting.value = false
    exportController = null
  }
}

async function calculateAllLayouts(refreshStats = true) {
  const generation = ++paginationGeneration
  isCalculating.value = true
  isCalculatingAll.value = true
  layoutError.value = ''
  fullLayouts.value = null
  try {
    const results = await paginateModels(models.value, generation)
    if (generation === paginationGeneration && results) {
      fullLayouts.value = results
      if (refreshStats) await nextTick()
      return results
    }
    return []
  } catch (error) {
    if (generation === paginationGeneration) {
      console.error('Unable to calculate all card print layouts:', error)
      layoutError.value = error.message
    }
    return []
  } finally {
    if (generation === paginationGeneration) {
      isCalculating.value = false
      isCalculatingAll.value = false
    }
  }
}
</script>

<style scoped>
.card-print-workspace {
  width: 90%;
  max-width: 1460px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.printing-proxies-link {
  color: var(--color-primary);
  text-decoration: none;
  white-space: nowrap;
}

.print-workspace-toolbar,
.print-workspace-stats {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
}

.selection-actions {
  display: flex;
  gap: var(--space-xs);
}

.pagination-info {
  margin-left: auto;
  color: var(--color-text-secondary);
}

.print-workspace-stats {
  justify-content: flex-start;
  flex-wrap: wrap;
  padding: var(--space-sm) var(--space-md);
  background: var(--overlay-black-heavy);
  border-radius: var(--radius-5);
}

.print-workspace-stats span {
  padding-right: var(--space-md);
  border-right: 1px solid var(--color-gray-medium);
  color: var(--color-text-secondary);
}

.print-workspace-stats strong {
  color: var(--color-text-primary);
}

.print-workspace-alert {
  margin: 0;
  padding: var(--space-md);
  color: var(--color-danger-text);
  background: color-mix(in srgb, var(--color-danger) 20%, black);
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-5);
}

.print-preview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(760px, 1fr));
  gap: var(--space-lg);
}

.print-preview-sentinel {
  min-height: var(--space-xl);
  color: var(--color-text-secondary);
  text-align: center;
}

.empty-message {
  text-align: center;
  color: var(--color-text-secondary);
}

.print-export-stage {
  position: fixed;
  left: -20000px;
  top: 0;
  width: 750px;
  pointer-events: none;
}

@media (max-width: 700px) {
  .print-preview-grid {
    grid-template-columns: 1fr;
  }

  .print-workspace-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .pagination-info {
    margin-left: 0;
  }
}
</style>
