<template>
    <div class="concept-section" :class="{ 'flush-top': flush }" v-if="hasContent || isEditMode">
        <div v-if="title" class="section-header"
            :class="{ 'edit-hover-area': showEditButton, 'has-center': $slots['header-center'] }">
            <h2 class="section-title">{{ title }}</h2>
            <div v-if="$slots['header-center']" class="section-header-center">
                <slot name="header-center" />
            </div>
            <div v-if="$slots['header-right']" class="section-header-right">
                <slot name="header-right" />
            </div>
            <FloatingActionButton v-if="showEditButton" :variant="isSectionEditing ? FAB_TYPES.CONFIRM : FAB_TYPES.EDIT"
                @click="$emit('toggle-edit')" size="small" visibility="always" />
        </div>
        <div v-if="!hasContent && isEditMode && !isSectionEditing" class="empty-section-placeholder">
            {{ emptyMessage }}
        </div>
        <slot />
    </div>
</template>

<script setup>
import FloatingActionButton from '@/components/ui/buttons/FloatingActionButton.vue'
import { FAB_TYPES } from '@/constants/fab'

defineProps({
    title: {
        type: String,
        default: ''
    },
    hasContent: {
        type: Boolean,
        required: true
    },
    isEditMode: {
        type: Boolean,
        default: false
    },
    emptyMessage: {
        type: String,
        default: 'No content added yet.'
    },
    showEditButton: {
        type: Boolean,
        default: false
    },
    isSectionEditing: {
        type: Boolean,
        default: false
    },
    flush: {
        type: Boolean,
        default: false
    }
})

defineEmits(['toggle-edit'])
</script>

<style scoped>
.concept-section {
    display: flex;
    flex-direction: column;
    width: 100%;
    margin-top: 0;
    margin-bottom: var(--space-lg);
    text-align: left;
}

.concept-section.flush-top {
    margin-top: 0;
}

.section-header {
    display: flex;
    position: relative;
    align-items: center;
    justify-content: space-between;
    margin-top: 0;
    margin-bottom: var(--space-lg);
}

.section-header.edit-hover-area {
    position: relative;
}

.section-title {
    font-weight: var(--font-weight-bold);
    margin: 0;
    font-size: var(--font-size-32);
}

.section-header-center {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
}

@media (hover: hover) and (min-width: 1024px) {
    .section-header-center {
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--transition-medium);
    }

    .concept-section:hover .section-header-center,
    .concept-section:focus-within .section-header-center {
        opacity: 1;
        pointer-events: auto;
    }
}

@media (prefers-reduced-motion: reduce) {
    .section-header-center {
        transition: none;
    }
}

@media (max-width: 1023px) {
    .section-header.has-center {
        flex-wrap: wrap;
    }

    .section-header-center {
        position: static;
        transform: none;
        order: 1;
        flex-basis: 100%;
        align-items: flex-start;
        flex-direction: column;
        margin-top: var(--space-md);
    }
}

.section-header-right {
    display: flex;
    align-items: center;
    gap: var(--space-md);
}

.empty-section-placeholder {
    padding: var(--space-xl);
    margin: var(--space-md) 0;
    text-align: center;
    color: var(--color-text-secondary);
    font-style: italic;
    background: var(--color-bg-secondary);
    border: 2px dashed var(--color-border-secondary);
    border-radius: var(--radius-10);
}
</style>
