<template>
    <div class="admin-layout">
        <header class="page-heading">
            <p class="eyebrow">ADMINISTRATION</p>
            <h1>Admin tools</h1>
            <p>Manage your site's settings and data.</p>
        </header>
        <aside class="admin-sidebar">
            <p class="sidebar-label">ADMINISTRATION</p>
            <nav aria-label="Admin tools">
                <button v-for="name in names" :key="name" type="button" class="nav-item"
                    :class="{ active: selected === name }" :aria-current="selected === name ? 'page' : undefined"
                    @click="selectTool(name)">{{ name }}</button>
            </nav>
        </aside>
        <main class="admin-content">
            <div v-for="name in names" :key="name" v-show="!isDesktop || selected === name" class="tool">
                <slot v-if="!isDesktop || visited.has(name)" :name="name.replaceAll(' ', '')" />
            </div>
        </main>
    </div>
</template>

<script setup>
import { onMounted, onUnmounted, provide, ref } from 'vue'

const props = defineProps({ names: { type: Array, required: true } })
const selected = ref('Ability Schools')
const isDesktop = ref(window.matchMedia('(min-width: 900px)').matches)
const visited = ref(new Set([selected.value]))
let media
const updateViewport = () => {
    if (!isDesktop.value && media.matches) visited.value = new Set(props.names)
    isDesktop.value = media.matches
}
const selectTool = (name) => {
    visited.value.add(name)
    selected.value = name
}
provide('adminDesktop', isDesktop)
onMounted(() => {
    media = window.matchMedia('(min-width: 900px)')
    updateViewport()
    media.addEventListener('change', updateViewport)
})
onUnmounted(() => media?.removeEventListener('change', updateViewport))
</script>

<style scoped>
.admin-layout {
    display: grid;
    grid-template-columns: 230px minmax(0, 1fr);
    gap: var(--space-xl);
    width: 100%;
    max-width: 1500px;
    box-sizing: border-box;
    margin: 0 auto;
    padding: var(--space-xl);
    color: var(--color-text-primary);
}
.admin-sidebar {
    align-self: start;
    position: sticky;
    top: var(--space-xl);
    max-height: calc(100vh - 2 * var(--space-xl));
    overflow-y: auto;
    background: var(--color-bg-secondary);
    border-radius: var(--radius-10);
    padding: var(--space-md);
}
.sidebar-label, .eyebrow {
    color: var(--color-primary);
    font-size: var(--font-size-12);
    font-weight: var(--font-weight-bold);
    letter-spacing: .1em;
}
.sidebar-label { padding: 0 var(--space-sm); }
nav { display: flex; flex-direction: column; gap: 2px; }
.nav-item {
    text-align: left;
    background: transparent;
    color: var(--color-text-primary);
    border: 0;
    border-radius: var(--radius-5);
    padding: var(--space-sm);
    cursor: pointer;
    font: inherit;
}
.nav-item:hover { background: var(--color-gray-dark); }
.nav-item.active { background: var(--color-primary); color: var(--color-primary-text); font-weight: var(--font-weight-bold); }
.nav-item:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.admin-content { min-width: 0; }
.page-heading { grid-column: 1 / -1; }
.page-heading h1 { margin: var(--space-sm) 0; }
.page-heading p:last-child { color: var(--color-gray-light); margin: 0; }
.tool { background: var(--color-bg-secondary); border-radius: var(--radius-10); padding: var(--space-xl); min-width: 0; }
@media (max-width: 899px) {
    .admin-layout { display: block; padding: var(--space-md); }
    .admin-sidebar { display: none; }
    .page-heading { margin-bottom: var(--space-xl); }
    .tool { padding: var(--space-md); margin-bottom: var(--space-sm); }
}
</style>
