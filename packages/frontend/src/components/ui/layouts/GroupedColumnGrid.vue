<template>
    <div class="grouped-column-container">
        <div class="grouped-display">
            <GroupSection v-for="group in groupedItems" :key="group.id || group.name"
                :group="{ ...group, collapsed: groupCollapsedState[group.id || group.name] ?? group.collapsed ?? false }"
                :gap="gap" :justify-content="justifyContent" @toggle-collapse="toggleGroupCollapse(group)">
                <template #item="{ item }">
                    <slot :item="item" />
                </template>
            </GroupSection>
        </div>
    </div>
</template>

<script setup>
import { ref } from 'vue'
import GroupSection from '@/components/ui/groups/GroupSection.vue'
import { useFilterPersistence } from '@/composables/useFilterPersistence'

const props = defineProps({
    groupedItems: { type: Array, default: () => [] },
    gap: { type: Number, default: 15 },
    justifyContent: { type: String, default: 'center' },
    persistenceKey: { type: String, default: null }
})

const groupCollapsedState = ref({})
if (props.persistenceKey) {
    useFilterPersistence(props.persistenceKey, { groupCollapsedState })
}

function toggleGroupCollapse(group) {
    const key = group.id || group.name
    const collapsed = groupCollapsedState.value[key] ?? group.collapsed ?? false
    groupCollapsedState.value = { ...groupCollapsedState.value, [key]: !collapsed }
}
</script>

<style scoped>
.grouped-column-container {
    width: 100%;
}

.grouped-display {
    display: flex;
    flex-direction: column;
    gap: var(--space-xl);
    margin-top: var(--space-xl);
}
</style>
