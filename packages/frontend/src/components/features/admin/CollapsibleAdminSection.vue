<template>
    <div class="collapsible-section">
        <h2 class="section-heading">
            <button type="button" class="section-header" :aria-expanded="!collapsed || isDesktop"
                :disabled="isDesktop" @click="toggle">
                <ChevronRightIcon v-if="collapsed && !isDesktop" class="chevron-icon" />
                <ChevronDownIcon v-else-if="!isDesktop" class="chevron-icon" />
                <span>{{ title }}</span>
            </button>
        </h2>
        <div v-if="hasOpened" v-show="!collapsed || isDesktop" class="section-content">
            <slot />
        </div>
    </div>
</template>

<script setup>
import { inject, ref, watch } from 'vue'
import { ChevronRightIcon, ChevronDownIcon } from '@heroicons/vue/24/outline'

defineProps({
    title: {
        type: String,
        required: true
    }
})

const collapsed = ref(true)
const isDesktop = inject('adminDesktop', ref(false))
const hasOpened = ref(isDesktop.value)
watch(isDesktop, (desktop) => { if (desktop) hasOpened.value = true })

const toggle = () => {
    collapsed.value = !collapsed.value
    if (!collapsed.value) hasOpened.value = true
}
</script>

<style scoped>
.collapsible-section {
    min-width: 0;
}

.section-heading { margin: 0; }
.section-header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font: inherit;
    font-size: var(--font-size-24);
    font-weight: var(--font-weight-bold);
    width: 100%;
    text-align: left;
    border: 0;
    background: transparent;
    color: var(--color-white);
    cursor: pointer;
    user-select: none;
    padding: 0.5rem 0;
    transition: color var(--duration-fast);
}
.section-header:disabled { cursor: default; opacity: 1; }
.section-header:focus-visible { outline: 2px solid var(--color-primary); }

.section-header:hover {
    color: var(--color-primary);
}

.chevron-icon {
    width: 24px;
    height: 24px;
    flex-shrink: 0;
}

.section-content {
    margin-top: 1.5rem;
}
</style>
