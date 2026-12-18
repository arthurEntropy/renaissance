<template>
    <div class="image-cleanup">
        <h3>Unused R2 Images</h3>
        <p>
            Scan only on the authoritative production server. Saved data and application code are checked;
            unsaved edits, backups, and external uses are not. Stop editing while reviewing and deleting.
            Deletion is permanent and includes all variants of a migrated image.
        </p>
        <div class="actions">
            <ActionButton variant="primary" :text="scanning ? 'Scanning...' : 'Scan Images'"
                :disabled="busy" @click="scanImages" />
            <ActionButton variant="outline" size="small" text="Select All" :disabled="busy || !scanned || !images.length"
                @click="selectAll" />
            <ActionButton variant="outline" size="small" text="Clear" :disabled="busy || !selected.size"
                @click="selected = new Set()" />
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <p v-if="status" role="status">{{ status }}</p>
        <template v-if="scanned">
            <p v-if="skippedObjects">
                {{ skippedObjects }} unrecognized bucket objects were skipped and cannot be deleted here.
            </p>
            <p v-if="!images.length">No unused images found.</p>
            <template v-else>
                <p>{{ images.length }} unused images found. Select up to {{ selectionLimit }} at a time.</p>
                <div class="image-list">
                    <div v-for="image in visibleImages" :key="image.id" class="image-item">
                        <input type="checkbox" :checked="selected.has(image.id)"
                            :disabled="busy || (!selected.has(image.id) && selected.size >= selectionLimit)"
                            :aria-label="`Select ${image.id}`" @change="toggle(image.id)" />
                        <a :href="image.url" target="_blank" rel="noopener noreferrer" :aria-label="`Open ${image.id}`">
                            <img :src="image.url" alt="" loading="lazy" decoding="async" />
                        </a>
                        <div class="image-details">
                            <a :href="image.url" target="_blank" rel="noopener noreferrer">{{ image.id }}</a>
                            <span>{{ image.objectCount }} {{ image.objectCount === 1 ? 'object' : 'objects' }}
                                · {{ formatSize(image.size) }}
                                <template v-if="image.lastModified"> · {{ formatDate(image.lastModified) }}</template>
                            </span>
                        </div>
                    </div>
                </div>
                <div class="actions pagination">
                    <ActionButton variant="outline" size="small" text="Previous" :disabled="busy || page === 0"
                        @click="page--" />
                    <span>Page {{ page + 1 }} of {{ pageCount }}</span>
                    <ActionButton variant="outline" size="small" text="Next"
                        :disabled="busy || page + 1 >= pageCount" @click="page++" />
                </div>
            </template>
        </template>
        <div class="footer">
            <span>{{ selected.size }} selected</span>
            <ActionButton variant="danger" :text="deleting ? 'Deleting...' : 'Delete Selected Images'"
                :disabled="busy || !scanned || !selected.size" @click="deleteImages" />
        </div>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import AdminCleanupService from '@/services/admin/adminCleanupService'
import { useConfirm } from '@/composables/useConfirm'

const selectionLimit = 10000
const pageSize = 25
const images = ref([])
const selected = ref(new Set())
const page = ref(0)
const scanning = ref(false)
const deleting = ref(false)
const scanned = ref(false)
const skippedObjects = ref(0)
const error = ref('')
const status = ref('')
const busy = computed(() => scanning.value || deleting.value)
const pageCount = computed(() => Math.ceil(images.value.length / pageSize))
const visibleImages = computed(() => images.value.slice(page.value * pageSize, (page.value + 1) * pageSize))

const formatSize = bytes => bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(1)} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
const formatDate = date => new Date(date).toLocaleDateString()

async function scanImages() {
    scanning.value = true
    scanned.value = false
    error.value = ''
    status.value = ''
    try {
        const result = await AdminCleanupService.scanImages()
        images.value = result.images
        skippedObjects.value = result.skippedObjects
        selected.value = new Set()
        page.value = 0
        scanned.value = true
    } catch (err) {
        error.value = err.message || 'Failed to scan unused images'
    } finally {
        scanning.value = false
    }
}

function selectAll() {
    selected.value = new Set(images.value.slice(0, selectionLimit).map(image => image.id))
}

function toggle(id) {
    const next = new Set(selected.value)
    if (next.has(id)) next.delete(id)
    else if (next.size < selectionLimit) next.add(id)
    else {
        error.value = `Select at most ${selectionLimit} images at a time.`
        return
    }
    error.value = ''
    selected.value = next
}

async function deleteImages() {
    const { confirm } = useConfirm()
    const count = selected.value.size
    if (!await confirm(`Permanently delete ${count} selected ${count === 1 ? 'image' : 'images'} and their variants from R2? Unsaved edits and external uses are not checked.`)) return
    deleting.value = true
    error.value = ''
    status.value = ''
    try {
        const result = await AdminCleanupService.deleteImages([...selected.value])
        await scanImages()
        status.value = `R2 confirmed deletion of ${result.deletedObjects} ${result.deletedObjects === 1 ? 'object' : 'objects'}.`
        if (result.errors.length) {
            const failure = `${result.errors.length} objects could not be confirmed deleted. Scan again to review remaining images.`
            error.value = [failure, error.value].filter(Boolean).join(' ')
            console.error('Image cleanup errors:', result.errors)
        }
    } catch (err) {
        scanned.value = false
        error.value = err.message || 'Failed to delete unused images'
    } finally {
        deleting.value = false
    }
}
</script>

<style scoped>
.image-cleanup {
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
    padding: var(--space-lg);
    background: var(--color-bg-primary);
    border-radius: var(--radius-10);
}
.image-cleanup h3, .image-cleanup p {
    margin: 0;
}
.actions, .footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-sm);
}
.error {
    color: var(--color-danger);
}
.image-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
}
.image-item {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    padding: var(--space-sm);
    background: var(--color-bg-secondary);
    border-radius: var(--radius-5);
}
.image-item img {
    width: 64px;
    height: 64px;
    object-fit: cover;
    border-radius: var(--radius-5);
}
.image-details {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: var(--space-xs);
    overflow-wrap: anywhere;
}
.image-details span {
    font-size: var(--font-size-12);
    color: var(--color-text-secondary);
}
.footer {
    justify-content: space-between;
    border-top: 1px solid var(--color-gray-dark);
    padding-top: var(--space-md);
}
</style>
