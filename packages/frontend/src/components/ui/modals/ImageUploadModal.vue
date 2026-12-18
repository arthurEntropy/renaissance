<template>
    <BaseModal title="Upload Image" :close-on-escape="false"
        :overlay-style="{ zIndex: 'calc(var(--z-modal-sheet) + 1)' }" @close="close">
        <div class="drop-zone" :class="{ dragging, selected: file }" @dragover.prevent="dragging = true"
            @dragleave.prevent="dragging = false" @drop.prevent="onDrop">
            <p>Drag and drop an image here, or choose a file.</p>
            <input ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp" :disabled="uploading" hidden
                @change="onChoose" />
            <ActionButton variant="neutral" size="large" :text="file ? 'Change file' : 'Choose file'"
                :disabled="uploading" @click="fileInput?.click()" />
            <span class="sr-only" role="status">{{ file ? 'Image selected' : '' }}</span>
            <p class="specs">JPG, PNG, or WebP. Maximum size: 20 MB.</p>
        </div>
        <p v-if="error" class="upload-error" role="alert">{{ error }}</p>
        <template #actions>
            <ActionButton variant="neutral" size="large" text="Cancel" :disabled="uploading" @click="close" />
            <ActionButton variant="primary" size="large" :disabled="!file || uploading" @click="upload">
                {{ uploading ? 'Uploading…' : 'Upload' }}
            </ActionButton>
        </template>
    </BaseModal>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import BaseModal from './BaseModal.vue'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import apiClient from '@/services/api/apiClient'

const emit = defineEmits(['close', 'uploaded'])
const file = ref(null)
const uploading = ref(false)
const dragging = ref(false)
const error = ref('')
const fileInput = ref(null)

function selectFile(selected) {
    error.value = ''
    file.value = null
    if (!selected) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(selected.type)) {
        error.value = 'Choose a JPEG, PNG, or WebP image.'
    } else if (selected.size > 20 * 1024 * 1024 || !selected.size) {
        error.value = 'Choose a non-empty image no larger than 20 MB.'
    } else {
        file.value = selected
    }
}

function onChoose(event) {
    selectFile(event.target.files[0])
    event.target.value = ''
}

function onDrop(event) {
    dragging.value = false
    if (uploading.value) return
    if (event.dataTransfer.files.length !== 1) {
        file.value = null
        error.value = 'Choose one image.'
        return
    }
    selectFile(event.dataTransfer.files[0])
    if (fileInput.value) fileInput.value.value = ''
}

function close() {
    if (!uploading.value) emit('close')
}

function onEscape(event) {
    if (event.key === 'Escape') {
        event.stopImmediatePropagation()
        close()
    }
}

async function upload() {
    if (!file.value || uploading.value) return
    uploading.value = true
    error.value = ''
    try {
        const response = await apiClient.post('/images', file.value, {
            headers: { 'Content-Type': 'application/octet-stream' },
            timeout: 120000,
        })
        emit('uploaded', response.data.url)
    } catch (err) {
        error.value = err.message || 'Image upload failed.'
    } finally {
        uploading.value = false
    }
}

onMounted(() => window.addEventListener('keydown', onEscape, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onEscape, true))
</script>

<style scoped>
.drop-zone {
    padding: var(--space-xl);
    text-align: center;
    border: 1px dashed var(--color-text-muted);
    border-radius: var(--radius-5);
}

.drop-zone.dragging {
    border-color: var(--color-primary);
}

.drop-zone.selected {
    border-color: var(--color-accent-gold);
}

.sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
}

.upload-error {
    color: var(--color-danger);
}

.specs {
    font-size: var(--font-size-12);
    color: var(--color-text-secondary);
}
</style>
