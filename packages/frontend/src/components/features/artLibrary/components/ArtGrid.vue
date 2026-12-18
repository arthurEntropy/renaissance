<template>
    <div class="art-grid-container">
        <!-- Grouped Display -->
        <div v-if="groupedArt && groupedArt.length > 0" class="grouped-art">
            <div v-for="group in groupedArt" :key="group.name" class="art-group">
                <h3 class="group-header" @click="toggleGroup(group.name)">
                    <ChevronRightIcon v-if="collapsedGroups[group.name]" class="chevron-icon" />
                    <ChevronDownIcon v-else class="chevron-icon" />
                    <span>{{ group.name }} <span class="group-count">({{ group.items.length }})</span></span>
                </h3>
                <VirtualArtGrid v-if="!collapsedGroups[group.name]" :items="group.items" :grid-size="gridSize"
                    :selected-ids="selectedIds" @card-click="handleCardClick" />
            </div>
        </div>

        <!-- Standard Display (no grouping) -->
        <VirtualArtGrid v-else-if="art.length > 0" :items="art" :grid-size="gridSize"
            :selected-ids="selectedIds" @card-click="handleCardClick" />

        <!-- Empty State -->
        <div v-else class="empty-state">
            <p>No art found matching your filters.</p>
            <ActionButton variant="primary" size="large" text="Add First Art" @click="$emit('add')" />
        </div>
    </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ChevronRightIcon, ChevronDownIcon } from '@heroicons/vue/24/outline'
import VirtualArtGrid from './VirtualArtGrid.vue'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import { useFilterPersistence } from '@/composables/useFilterPersistence'

const props = defineProps({
    art: {
        type: Array,
        required: true
    },
    groupedArt: {
        type: Array,
        default: null
    },
    gridSize: {
        type: String,
        required: true
    },
    selectedItems: {
        type: Array,
        required: true
    }
})

const emit = defineEmits(['cardClick', 'add'])
const selectedIds = computed(() => new Set(props.selectedItems))

// Track collapsed state for each group by name (persisted across page views)
const collapsedGroups = ref({})
useFilterPersistence('art-groups', { collapsedGroups })

const toggleGroup = (groupName) => {
    collapsedGroups.value = { ...collapsedGroups.value, [groupName]: !collapsedGroups.value[groupName] }
}

const handleCardClick = (event, art) => {
    emit('cardClick', event, art)
}
</script>

<style scoped>
.art-grid-container {
    min-width: 100%;
    margin-top: var(--space-xl);
}

.grouped-art {
    display: flex;
    flex-direction: column;
    gap: var(--space-xl);
}

.art-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
}

.group-header {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    font-size: var(--font-size-20);
    font-weight: var(--font-weight-bold);
    color: var(--color-primary);
    margin: 0;
    padding-bottom: var(--space-sm);
    border-bottom: 2px solid var(--color-border-secondary);
    cursor: pointer;
    user-select: none;
    transition: var(--transition-color);
}

.group-header:hover {
    color: var(--color-primary-hover);
}

.chevron-icon {
    width: 20px;
    height: 20px;
    flex-shrink: 0;
    transition: var(--transition-normal);
}

.group-count {
    font-size: var(--font-size-16);
    font-weight: var(--font-weight-normal);
    color: var(--color-text-secondary);
}

/* Empty State */
.empty-state {
    text-align: center;
    padding: var(--space-xl) var(--space-lg);
    background: var(--color-bg-secondary);
    border-radius: var(--radius-10);
    color: var(--color-text-secondary);
    min-height: 300px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 100%;
}

.empty-state p {
    margin-bottom: var(--space-lg);
    font-size: var(--font-size-18);
}
</style>
