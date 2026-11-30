<template>
    <ul class="tree">
        <li v-for="directory in node.directories" :key="directory.path">
            <details :open="expanded || undefined">
                <summary>{{ directory.name }}</summary>
                <DataFileTree :node="directory" :selected="selected" :expanded="expanded" @select="$emit('select', $event)" />
            </details>
        </li>
        <li v-for="file in node.files" :key="file.path">
            <button type="button" class="file" :class="{ selected: selected === file.path }"
                :aria-current="selected === file.path ? 'true' : undefined"
                @click="$emit('select', file.path)">{{ file.name }}</button>
        </li>
    </ul>
</template>

<script setup>
defineProps({
    node: { type: Object, required: true },
    selected: { type: String, default: '' },
    expanded: { type: Boolean, default: false }
})
defineEmits(['select'])
</script>

<style scoped>
.tree { list-style: none; padding: 0 0 0 var(--space-md); margin: 0; }
summary, .file { padding: 4px; cursor: pointer; overflow-wrap: anywhere; }
summary { color: var(--color-primary); }
.file { text-align: left; border: 0; border-radius: var(--radius-5); background: transparent; color: var(--color-text-primary); font: inherit; }
.file:hover, .file.selected { background: var(--color-gray-medium); }
.file:focus-visible, summary:focus-visible { outline: 2px solid var(--color-primary); }
</style>
