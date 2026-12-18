<template>
    <div class="image-url-row">
        <slot />
        <button type="button" class="upload-button" title="Upload image" aria-label="Upload image"
            @click="openModal">
            <ArrowUpTrayIcon class="upload-icon" />
        </button>
        <ImageUploadModal v-if="open" @close="closeModal" @uploaded="onUploaded" />
    </div>
</template>

<script setup>
import { ref } from 'vue'
import { ArrowUpTrayIcon } from '@heroicons/vue/24/outline'
import ImageUploadModal from '@/components/ui/modals/ImageUploadModal.vue'

const emit = defineEmits(['uploaded', 'open-change'])
const open = ref(false)

function openModal() {
    open.value = true
    emit('open-change', true)
}

function closeModal() {
    open.value = false
    emit('open-change', false)
}

function onUploaded(url) {
    emit('uploaded', url)
    closeModal()
}
</script>

<style scoped>
.image-url-row {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    width: 100%;
    min-width: 0;
    flex: 1;
}

.image-url-row :slotted(input) {
    flex: 1;
    min-width: 0;
}

.upload-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    padding: var(--space-sm);
    background: var(--overlay-white-medium);
    color: var(--color-text-primary);
    border: 1px solid var(--overlay-white-medium);
    border-radius: var(--radius-5);
    cursor: pointer;
}

.upload-button:hover {
    background: var(--overlay-white-heavy);
}

.upload-icon {
    width: 20px;
    height: 20px;
}
</style>
