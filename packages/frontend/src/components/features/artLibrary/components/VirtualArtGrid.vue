<template>
    <div ref="grid" class="art-grid" :class="`grid-size-${gridSize}`" :style="{ height: `${totalHeight}px` }">
        <div v-for="row in renderedRows" :key="row.index" :ref="el => setRowElement(row.index, el)"
            class="art-grid-row" :style="{ top: `${row.top}px` }" @focusin="focusedRow = row.index"
            @focusout="handleFocusOut" @keydown="handleKeydown($event, row.index)">
            <ArtCard v-for="artItem in row.items" :key="artItem.id" :art="artItem" :grid-size="gridSize"
                :is-selected="selectedIds.has(artItem.id)" @click="emit('cardClick', $event, artItem)" />
        </div>
    </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ArtCard from './ArtCard.vue'
import { getRowOffsets, getVisibleRows } from './virtualArtRows'

const props = defineProps({
    items: { type: Array, required: true },
    gridSize: { type: String, required: true },
    selectedIds: { type: Set, required: true }
})
const emit = defineEmits(['cardClick'])

const OVERSCAN = 1000
const grid = ref(null)
const columnCount = ref(1)
const rowGap = ref(0)
const estimatedRowHeight = ref(350)
const rowHeights = ref(new Map())
const viewport = ref({ top: 0, bottom: 0 })
const isNear = ref(false)
const focusedRow = ref(null)
const forcedRow = ref(null)
const rowElements = new Map()
let resizeObserver
let rowObserver
let intersectionObserver
let frame = null
let previousWidth = 0

const rowCount = computed(() => Math.ceil(props.items.length / columnCount.value))
const offsets = computed(() =>
    getRowOffsets(rowCount.value, rowHeights.value, estimatedRowHeight.value, rowGap.value)
)
const totalHeight = computed(() => Math.max(0, offsets.value[rowCount.value] - rowGap.value))

const renderedRows = computed(() => {
    const retained = [focusedRow.value, forcedRow.value]
    const indices = isNear.value
        ? getVisibleRows(offsets.value, viewport.value.top, viewport.value.bottom, OVERSCAN, retained)
        : [...new Set(retained)].filter(index => index !== null && index >= 0 && index < rowCount.value).sort((a, b) => a - b)
    return indices.map(index => ({
        index,
        top: offsets.value[index],
        items: props.items.slice(index * columnCount.value, (index + 1) * columnCount.value)
    }))
})

function updateViewport() {
    if (!grid.value) return
    const top = grid.value.getBoundingClientRect().top
    viewport.value = { top: -top, bottom: window.innerHeight - top }
}

function scheduleViewportUpdate() {
    if (frame !== null) return
    frame = requestAnimationFrame(() => {
        frame = null
        updateViewport()
    })
}

function updateMetrics() {
    if (!grid.value) return
    const style = getComputedStyle(grid.value)
    const tracks = style.gridTemplateColumns.split(' ').filter(Boolean)
    const count = tracks.length && tracks[0] !== 'none' ? tracks.length : 1
    const width = grid.value.getBoundingClientRect().width
    const gap = parseFloat(style.columnGap) || 0
    const cardWidth = (width - gap * (count - 1)) / count
    if (count !== columnCount.value || width !== previousWidth) rowHeights.value = new Map()
    previousWidth = width
    columnCount.value = count
    rowGap.value = parseFloat(style.rowGap) || 0
    estimatedRowHeight.value = cardWidth + (props.gridSize === 'small' ? 45 : 75)
    updateViewport()
}

function setRowElement(index, element) {
    const previous = rowElements.get(index)
    if (previous === element) return
    if (previous) rowObserver?.unobserve(previous)
    if (element) {
        element.dataset.rowIndex = index
        rowElements.set(index, element)
        rowObserver?.observe(element)
    } else {
        rowElements.delete(index)
    }
}

function handleFocusOut(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) focusedRow.value = null
}

async function handleKeydown(event, rowIndex) {
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return
    const cards = [...event.currentTarget.querySelectorAll('.art-card')]
    const position = cards.indexOf(event.target)
    if (position < 0) return
    const itemIndex = rowIndex * columnCount.value + position + (event.shiftKey ? -1 : 1)
    if (itemIndex < 0 || itemIndex >= props.items.length) return
    const targetRow = Math.floor(itemIndex / columnCount.value)
    if (rowElements.has(targetRow)) return
    event.preventDefault()
    forcedRow.value = targetRow
    await nextTick()
    rowElements.get(targetRow)?.querySelectorAll('.art-card')[itemIndex % columnCount.value]?.focus()
    forcedRow.value = null
}

watch(() => props.items, () => {
    rowHeights.value = new Map()
    focusedRow.value = null
    scheduleViewportUpdate()
})
watch(() => props.gridSize, async () => {
    rowHeights.value = new Map()
    await nextTick()
    updateMetrics()
})

onMounted(() => {
    rowObserver = new ResizeObserver(entries => {
        const heights = new Map(rowHeights.value)
        let changed = false
        for (const entry of entries) {
            const index = Number(entry.target.dataset.rowIndex)
            const height = entry.contentRect.height
            if (height > 0 && heights.get(index) !== height) {
                heights.set(index, height)
                changed = true
            }
        }
        if (changed) {
            rowHeights.value = heights
            scheduleViewportUpdate()
        }
    })
    for (const [index, element] of rowElements) {
        element.dataset.rowIndex = index
        rowObserver.observe(element)
    }
    resizeObserver = new ResizeObserver(updateMetrics)
    resizeObserver.observe(grid.value)
    if (typeof IntersectionObserver === 'undefined') {
        isNear.value = true
        window.addEventListener('scroll', scheduleViewportUpdate, { passive: true })
    } else {
        intersectionObserver = new IntersectionObserver(entries => {
            isNear.value = entries[0].isIntersecting
            if (isNear.value) {
                updateViewport()
                window.addEventListener('scroll', scheduleViewportUpdate, { passive: true })
            } else {
                window.removeEventListener('scroll', scheduleViewportUpdate)
            }
        }, { rootMargin: `${OVERSCAN}px` })
        intersectionObserver.observe(grid.value)
    }
    window.addEventListener('resize', updateMetrics)
    updateMetrics()
})

onBeforeUnmount(() => {
    resizeObserver?.disconnect()
    rowObserver?.disconnect()
    intersectionObserver?.disconnect()
    window.removeEventListener('scroll', scheduleViewportUpdate)
    window.removeEventListener('resize', updateMetrics)
    if (frame !== null) cancelAnimationFrame(frame)
})
</script>

<style scoped>
.art-grid {
    position: relative;
    display: grid;
}

.art-grid-row {
    position: absolute;
    left: 0;
    width: 100%;
    display: grid;
    grid-template-columns: inherit;
    column-gap: inherit;
}

.art-grid.grid-size-large {
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: var(--space-lg);
}

.art-grid.grid-size-small {
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: var(--space-md);
}

@media (min-width: 1400px) {
    .art-grid.grid-size-large { grid-template-columns: repeat(4, 1fr); }
    .art-grid.grid-size-small { grid-template-columns: repeat(8, 1fr); }
}

@media (max-width: 1100px) {
    .art-grid.grid-size-large { grid-template-columns: repeat(3, 1fr); }
    .art-grid.grid-size-small { grid-template-columns: repeat(6, 1fr); }
}

@media (max-width: 768px) {
    .art-grid.grid-size-large { grid-template-columns: repeat(2, 1fr); }
    .art-grid.grid-size-small { grid-template-columns: repeat(4, 1fr); }
}

@media (max-width: 480px) {
    .art-grid.grid-size-large { grid-template-columns: 1fr; }
    .art-grid.grid-size-small { grid-template-columns: repeat(2, 1fr); }
}

.grid-size-small :deep(.art-card) {
    border-radius: var(--radius-5);
}

.grid-size-small :deep(.art-info) {
    padding: var(--space-xs);
}

.grid-size-small :deep(.art-tags) {
    gap: 2px;
}

.grid-size-small :deep(.art-type) {
    padding: 2px 4px;
}

.grid-size-small :deep(.chip) {
    padding: 2px 4px;
    font-size: var(--font-size-10);
}
</style>
