<template>
    <div class="group-section">
        <h3 class="group-header">
            <ChevronRightIcon v-if="group.collapsed" class="chevron-icon" @click="$emit('toggle-collapse')" />
            <ChevronDownIcon v-else class="chevron-icon" @click="$emit('toggle-collapse')" />

            <span @click="$emit('toggle-collapse')" class="group-name">
                {{ group.name }} <span class="group-count">({{ group.items.length }})</span>
            </span>
        </h3>
        <div v-if="!group.collapsed" class="group-content">
            <ColumnGrid :items="group.items" :gap="gap" :justify-content="justifyContent">
                <template #default="{ item }">
                    <slot name="item" :item="item" />
                </template>
            </ColumnGrid>
        </div>
    </div>
</template>

<script setup>
import { ChevronRightIcon, ChevronDownIcon } from '@heroicons/vue/24/outline'
import ColumnGrid from '@/components/ui/layouts/ColumnGrid.vue'

defineProps({
    group: {
        type: Object,
        required: true,
        validator: (value) => {
            return value.name && Array.isArray(value.items) && typeof value.collapsed === 'boolean'
        }
    },
    gap: {
        type: Number,
        default: 15
    },
    justifyContent: {
        type: String,
        default: 'center'
    }
})

defineEmits(['toggle-collapse'])

</script>

<style scoped>
.group-section {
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
    cursor: pointer;
    transition: var(--transition-normal);
}

.group-name {
    flex: 1;
    cursor: pointer;
    text-align: left;
}

.group-count {
    font-size: var(--font-size-16);
    font-weight: var(--font-weight-normal);
    color: var(--color-text-secondary);
}

.group-content {
    width: 100%;
}

</style>
