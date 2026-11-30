<template>
    <div class="viewer">
        <p class="notice">Changes affect live site data. Back up your data before editing, and reload the page after changes before using other tools.</p>
        <form class="search" @submit.prevent="search">
            <label>Filename <input v-model="filename" placeholder="Search filenames" /></label>
            <label>File content <input v-model="keyword" placeholder="Search text" /></label>
            <ActionButton variant="primary" text="Search" :disabled="loading" @click="search" />
        </form>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <p v-if="status" role="status">{{ status }}</p>
        <div class="workspace">
            <div class="browser">
                <div class="browser-heading">
                    <strong>Files ({{ paths.length }})</strong>
                    <ActionButton variant="outline" size="small" text="New file" :disabled="busy" @click="newFile" />
                </div>
                <p v-if="loading">Loading files...</p>
                <p v-else-if="!paths.length">No files found.</p>
                <DataFileTree v-else :key="treeKey" :node="tree" :selected="selectedPath" :expanded="hasSearch"
                    @select="openFile" />
            </div>
            <div class="editor">
                <template v-if="creating || selectedPath">
                    <label v-if="creating">New file path (in an existing directory)
                        <input v-model="newPath" placeholder="abilities/example.json" />
                    </label>
                    <strong v-else class="path">{{ selectedPath }}</strong>
                    <p v-if="dirty" class="unsaved">Unsaved changes</p>
                    <p v-if="!editable">This file is not UTF-8 text and cannot be edited or searched by content.</p>
                    <textarea v-else v-model="content" aria-label="File editor" spellcheck="false" :disabled="busy" />
                    <div class="actions">
                        <ActionButton v-if="editable" variant="primary" :text="creating ? 'Create file' : 'Save changes'"
                            :disabled="busy || (!creating && !dirty)" @click="save" />
                        <ActionButton v-if="!creating" variant="outline" text="Reload"
                            :disabled="busy" @click="openFile(selectedPath, true)" />
                        <ActionButton v-if="!creating" variant="danger" text="Delete file"
                            :disabled="busy" @click="remove" />
                    </div>
                </template>
                <p v-else>Select a file to view or edit it, or create a new file.</p>
            </div>
        </div>
    </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import DataFileTree from './DataFileTree.vue'
import apiClient from '@/services/api/apiClient'
import apiCache from '@/services/api/cache'
import { useConfirm } from '@/composables/useConfirm'

const filename = ref('')
const keyword = ref('')
const paths = ref([])
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const status = ref('')
const selectedPath = ref('')
const creating = ref(false)
const newPath = ref('')
const content = ref('')
const original = ref('')
const version = ref('')
const editable = ref(true)
const hasSearch = ref(false)
const treeKey = ref(0)
const dirty = computed(() => content.value !== original.value || (creating.value && !!newPath.value))

const tree = computed(() => {
    const root = { directories: [], files: [] }
    for (const path of paths.value) {
        const parts = path.split('/')
        let node = root
        let prefix = ''
        for (const part of parts.slice(0, -1)) {
            prefix = prefix ? `${prefix}/${part}` : part
            let directory = node.directories.find(item => item.name === part)
            if (!directory) {
                directory = { name: part, path: prefix, directories: [], files: [] }
                node.directories.push(directory)
            }
            node = directory
        }
        node.files.push({ name: parts.at(-1), path })
    }
    return root
})

async function discardChanges() {
    return !dirty.value || await useConfirm().confirm('Discard unsaved changes?', { title: 'Unsaved changes' })
}

async function search() {
    loading.value = true
    error.value = ''
    try {
        const response = await apiClient.get('/admin/files', {
            params: { filename: filename.value, content: keyword.value }, cache: false, timeout: 60000
        })
        paths.value = response.data
        hasSearch.value = !!(filename.value || keyword.value)
        treeKey.value++
    } catch (err) {
        error.value = err.message
    } finally {
        loading.value = false
    }
}

async function openFile(path, reload = false) {
    if (busy.value || (!reload && path === selectedPath.value && !creating.value)) return
    if (!await discardChanges()) return
    busy.value = true
    error.value = ''
    status.value = ''
    try {
        const response = await apiClient.get('/admin/files/content', { params: { path }, cache: false })
        selectedPath.value = path
        creating.value = false
        content.value = original.value = response.data.content ?? ''
        editable.value = response.data.editable
        version.value = response.data.version
    } catch (err) {
        error.value = err.message
    } finally {
        busy.value = false
    }
}

async function newFile() {
    if (!await discardChanges()) return
    creating.value = true
    editable.value = true
    selectedPath.value = ''
    newPath.value = ''
    content.value = original.value = ''
    error.value = status.value = ''
}

async function save() {
    busy.value = true
    error.value = status.value = ''
    try {
        const path = creating.value ? newPath.value : selectedPath.value
        const payload = { path, content: content.value, version: version.value }
        const response = creating.value
            ? await apiClient.post('/admin/files', payload)
            : await apiClient.put('/admin/files', payload)
        apiCache.clear()
        selectedPath.value = response.data.path
        creating.value = false
        original.value = response.data.content
        version.value = response.data.version
        await search()
        status.value = 'File saved.'
    } catch (err) {
        error.value = err.message
    } finally {
        busy.value = false
    }
}

async function remove() {
    if (!await useConfirm().confirm(`Permanently delete "${selectedPath.value}"? This cannot be undone.`, {
        title: 'Delete file', confirmLabel: 'Delete'
    })) return
    busy.value = true
    error.value = status.value = ''
    try {
        await apiClient.delete('/admin/files', { data: { path: selectedPath.value, version: version.value } })
        apiCache.clear()
        selectedPath.value = ''
        content.value = original.value = ''
        await search()
        status.value = 'File deleted.'
    } catch (err) {
        error.value = err.message
    } finally {
        busy.value = false
    }
}

function beforeUnload(event) {
    if (dirty.value) {
        event.preventDefault()
        event.returnValue = ''
    }
}
onBeforeRouteLeave(async () => await discardChanges())
onMounted(() => { window.addEventListener('beforeunload', beforeUnload); search() })
onUnmounted(() => window.removeEventListener('beforeunload', beforeUnload))
</script>

<style scoped>
.notice { color: var(--color-gray-light); }
.search, .actions, .browser-heading { display: flex; align-items: end; gap: var(--space-sm); flex-wrap: wrap; }
.search label, .editor label { display: flex; flex-direction: column; gap: var(--space-sm); flex: 1; min-width: 150px; }
input, textarea { background: var(--color-bg-primary); border: 1px solid var(--color-gray-medium); border-radius: var(--radius-5); color: var(--color-text-primary); padding: var(--space-sm); font: inherit; }
input:focus, textarea:focus { outline: 2px solid var(--color-primary); }
.workspace { display: grid; grid-template-columns: minmax(180px, 280px) minmax(0, 1fr); gap: var(--space-md); margin-top: var(--space-lg); }
.browser, .editor { min-width: 0; background: var(--color-bg-primary); border-radius: var(--radius-5); padding: var(--space-md); }
.browser { max-height: 70vh; overflow: auto; }
.browser-heading { justify-content: space-between; align-items: center; margin-bottom: var(--space-md); }
.editor { display: flex; flex-direction: column; gap: var(--space-md); }
.editor textarea { width: 100%; min-height: 55vh; resize: vertical; font-family: monospace; box-sizing: border-box; }
.path { overflow-wrap: anywhere; }
.error { color: var(--color-danger); }
.unsaved { color: var(--color-primary); margin: 0; }
@media (max-width: 899px) {
    .workspace { grid-template-columns: minmax(0, 1fr); }
    .browser { max-height: 40vh; }
    .editor textarea { min-height: 40vh; }
}
</style>
