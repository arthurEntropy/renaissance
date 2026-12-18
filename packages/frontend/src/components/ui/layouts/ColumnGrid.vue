<template>
    <div ref="container" class="column-grid" :style="{ gap: `${gap}px`, justifyContent }">
        <div v-for="(column, index) in columns" :key="index" class="column-grid-column" :style="{ gap: `${gap}px` }">
            <div v-for="item in column" :key="item.id" class="column-grid-item">
                <slot :item="item" />
            </div>
        </div>
    </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
    items: { type: Array, required: true },
    gap: { type: Number, default: 20 },
    justifyContent: { type: String, default: 'center' }
})

const container = ref(null)
const columnCount = ref(0)
const columns = computed(() => {
    const result = Array.from({ length: columnCount.value }, () => [])
    if (!result.length) return result
    props.items.forEach((item, index) => result[index % result.length].push(item))
    return result
})

let observer
function updateColumnCount() {
    if (!container.value) return
    const tracks = getComputedStyle(container.value).gridTemplateColumns
    columnCount.value = tracks && tracks !== 'none' ? tracks.split(' ').filter(Boolean).length : 1
}

onMounted(() => {
    updateColumnCount()
    observer = new ResizeObserver(updateColumnCount)
    observer.observe(container.value)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<style scoped>
.column-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, var(--card-width));
    width: 100%;
    align-items: start;
    box-sizing: border-box;
}

.column-grid-column {
    min-width: 0;
    display: flex;
    flex-direction: column;
}

.column-grid-item {
    min-width: 0;
}
</style>
