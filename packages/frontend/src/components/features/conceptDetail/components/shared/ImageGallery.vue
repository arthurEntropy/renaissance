<template>
  <div ref="galleryElement" class="image-gallery">

    <!-- Main image with navigation controls and edit button -->
    <div v-if="displayImages.length > 0" class="enlarged-image-wrapper edit-hover-area" @mouseenter="showNav = true"
      @mouseleave="showNav = false" @touchstart="handleTouchStart" @touchmove="handleTouchMove"
      @touchend="handleTouchEnd" @touchcancel="handleTouchCancel">

      <!-- Navigation button - previous image -->
      <button v-if="showNav && displayImages.length > 1" class="nav-button left" @click.stop="prevImage"
        aria-label="Previous image">
        <ChevronLeftIcon class="nav-icon" />
      </button>

      <!-- Image -->
      <img :src="optimizedMainImage" :alt="`Image ${selectedIndex + 1}`" class="enlarged-image"
        :loading="lazy ? 'lazy' : 'eager'" decoding="async"
        @click="handleImageClick" />

      <!-- Edit button - only in manual mode -->
      <FloatingActionButton v-if="editable && isManualOrCombined" :variant="FAB_TYPES.EDIT" :size="FAB_SIZES.SMALL"
        :visibility="FAB_VISIBILITIES.ON_HOVER" class="edit-button-overlay" @click.stop="openEditModal" />

      <!-- Navigation button - next image -->
      <button v-if="showNav && displayImages.length > 1" class="nav-button right" @click.stop="nextImage"
        aria-label="Next image">
        <ChevronRightIcon class="nav-icon" />
      </button>
    </div>

    <!-- Thumbnails grid -->
    <div v-if="(editable && isManualOrCombined) || displayImages.length > 1" class="thumbs-container">

      <!-- Viewport clips the sliding grid -->
      <div class="thumbs-viewport">
        <Transition :name="`slide-${slideDirection}`">
          <div :key="thumbnailPage" class="thumbs-grid">

            <!-- Editable mode -->
            <template v-if="editable && isManualOrCombined">

              <!-- Draggable thumbnails (current page only) -->
              <draggable v-model="pagedLocalImages" class="draggable-container" handle=".thumb-drag-handle"
                item-key="index" animation="150" ghost-class="ghost-thumb" @end="onDragEnd">
                <template #item="{ index }">
                  <div class="thumb-wrapper">
                    <FloatingActionButton :variant="FAB_TYPES.DRAG" :size="FAB_SIZES.SMALL"
                      :visibility="FAB_VISIBILITIES.ON_HOVER" class="thumb-drag-handle" />
                    <img :src="optimizedThumbnails[globalIndex(index)]" :alt="`Thumbnail ${globalIndex(index) + 1}`"
                      class="thumb-image" loading="lazy" decoding="async" @click="selectImage(globalIndex(index))" />
                    <div v-if="selectedIndex === globalIndex(index)" class="thumb-selected-overlay"></div>
                  </div>
                </template>
              </draggable>

              <!-- Add button on last page only -->
              <div v-if="thumbnailPage === totalThumbnailPages - 1" class="thumb-wrapper add-image-thumb"
                @click="addNewImage">
                <div class="add-image-placeholder">
                  <span class="add-icon">+</span>
                </div>
              </div>
            </template>

            <!-- Non-editable mode or auto mode -->
            <template v-else>

              <!-- Thumbnails (current page only) -->
              <div v-for="(img, localIdx) in pagedDisplayImages" :key="img + globalIndex(localIdx)"
                class="thumb-wrapper" @click="selectImage(globalIndex(localIdx))">
                <img :src="optimizedThumbnails[globalIndex(localIdx)]" :alt="`Thumbnail ${globalIndex(localIdx) + 1}`"
                  class="thumb-image" loading="lazy" decoding="async" />
                <div v-if="selectedIndex === globalIndex(localIdx)" class="thumb-selected-overlay"></div>
              </div>

            </template>
          </div>
        </Transition>
      </div>

      <!-- Overlaid prev/next page buttons -->
      <button v-if="totalThumbnailPages > 1" class="thumb-page-nav left" @click="prevThumbnailPage"
        aria-label="Previous thumbnail page">
        <ChevronLeftIcon class="nav-icon" />
      </button>
      <button v-if="totalThumbnailPages > 1" class="thumb-page-nav right" @click="nextThumbnailPage"
        aria-label="Next thumbnail page">
        <ChevronRightIcon class="nav-icon" />
      </button>

    </div>

    <!-- Thumbnail page dots -->
    <div v-if="totalThumbnailPages > 1" class="thumb-dots">
      <span v-for="page in visibleDotPages" :key="page" class="thumb-dot" :class="{ active: page === thumbnailPage }"
        @click="goToThumbnailPage(page)"></span>
    </div>

    <!-- Add Image Modal -->
    <div v-if="addModalOpen" class="modal-overlay" @click.self="closeAddModal">
      <div class="modal-content">
        <h3>Add New Image</h3>
        <ImageUrlUpload @uploaded="newImageUrl = $event">
          <input type="text" v-model="newImageUrl" class="modal-input" placeholder="Enter image URL" ref="addUrlInput" />
        </ImageUrlUpload>
        <div class="modal-buttons">
          <ActionButton variant="neutral" size="small" text="Cancel" @click="closeAddModal" />
          <ActionButton variant="primary" size="small" text="Add Image" @click="saveNewImage" />
        </div>
      </div>
    </div>

    <!-- Edit Image Modal -->
    <div v-if="editModalOpen" class="modal-overlay" @click.self="closeEditModal">
      <div class="modal-content">
        <h3>Edit Image</h3>
        <ImageUrlUpload @uploaded="editImageUrl = $event">
          <input type="text" v-model="editImageUrl" class="modal-input" placeholder="Enter image URL"
            ref="editUrlInput" />
        </ImageUrlUpload>
        <div class="modal-buttons">
          <ActionButton variant="danger" size="small" text="Delete" @click="deleteImage" />
          <ActionButton variant="neutral" size="small" text="Cancel" @click="closeEditModal" />
          <ActionButton variant="success" size="small" text="Save" @click="saveImageUrl" />
        </div>
      </div>
    </div>

    <!-- Full Size Image Modal -->
    <FullSizeImageModal :is-open="fullSizeModalOpen" :image-url="displayImages[fullSizeIndex] || ''"
      :show-edit-button="editable && isManualOrCombined" :has-previous="fullSizeIndex > 0"
      :has-next="fullSizeIndex < displayImages.length - 1" @navigate="navigateFullSize" @close="closeFullSizeModal"
      @edit="openEditModal" />
  </div>
</template>

<script setup>
import { ref, watch, computed, nextTick } from 'vue'
import draggable from 'vuedraggable'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import FloatingActionButton from '@/components/ui/buttons/FloatingActionButton.vue'
import { FAB_TYPES, FAB_SIZES, FAB_VISIBILITIES } from '@/constants/fab'
import FullSizeImageModal from '@/components/ui/modals/FullSizeImageModal.vue'
import ImageUrlUpload from '@/components/ui/forms/ImageUrlUpload.vue'
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/vue/24/outline'
import { useArtStore } from '@/stores/artStore'
import { ART_TYPES, IMAGE_GALLERY_MODES, MIDJOURNEY_IMAGE_CONTEXTS } from '@shared/constants/artConstants.js'
import { useOptimizedImage, useOptimizedImages } from '@/composables/useOptimizedImage'
import { useImagePreloader } from '@/composables/useImagePreloader'
import { useNearViewport } from '@/composables/useNearViewport'
import { getOptimizedImageUrl } from '@/utils/imageOptimization'
import { useConfirm } from '@/composables/useConfirm'

const props = defineProps({
  images: {
    type: Array,
    required: true,
  },
  editable: {
    type: Boolean,
    default: false,
  },
  lazy: {
    type: Boolean,
    default: false
  },
  mode: {
    type: String,
    default: IMAGE_GALLERY_MODES.MANUAL,
    validator: (value) => Object.values(IMAGE_GALLERY_MODES).includes(value)
  },
  autoSourceType: {
    type: String,
    default: ART_TYPES.FACES,
    validator: (value) => Object.values(ART_TYPES).includes(value)
  },
  autoSourceId: {
    type: String,
    default: null
  },
  excludeUrls: {
    type: Array,
    default: () => []
  }
})

// Emits
const emit = defineEmits(['update:images'])

// Stores
const artStore = useArtStore()

const isManualOrCombined = computed(() =>
  props.mode === IMAGE_GALLERY_MODES.MANUAL || props.mode === IMAGE_GALLERY_MODES.COMBINED
)

// Thumbnail pagination constants
const THUMBS_PER_PAGE = 5 // 5 columns × 1 row
const MAX_VISIBLE_DOTS = 25
const MAX_TOTAL_IMAGES = MAX_VISIBLE_DOTS * THUMBS_PER_PAGE

// If auto mode, compute images from art store; else use provided images
const displayImages = computed(() => {
  if (props.mode === IMAGE_GALLERY_MODES.AUTO && props.autoSourceId) {
    const autoImages = artStore.getByTypeAndSource(props.autoSourceType, props.autoSourceId)
    return autoImages.map(item => item.url).filter(url => !props.excludeUrls.includes(url)).slice(0, MAX_TOTAL_IMAGES)
  }
  if (props.mode === IMAGE_GALLERY_MODES.COMBINED && props.autoSourceId) {
    if (props.editable) return props.images
    const autoImages = artStore.getByTypeAndSource(props.autoSourceType, props.autoSourceId)
    const autoUrls = autoImages.map(a => a.url).filter(url => !props.images.includes(url))
    return [...props.images, ...autoUrls.slice(0, MAX_TOTAL_IMAGES - props.images.length)]
  }
  return props.images.slice(0, MAX_TOTAL_IMAGES)
})

// Reactive state
const selectedIndex = ref(0)

// Optimize images for display
const optimizedMainImage = useOptimizedImage(
  () => displayImages.value[selectedIndex.value],
  MIDJOURNEY_IMAGE_CONTEXTS.MEDIUM
)
const optimizedThumbnails = useOptimizedImages(displayImages, MIDJOURNEY_IMAGE_CONTEXTS.THUMBNAIL)

const galleryElement = ref(null)
const isNearViewport = useNearViewport(galleryElement)
const preloadImages = computed(() => isNearViewport.value ? displayImages.value : [])
useImagePreloader(preloadImages, selectedIndex, MIDJOURNEY_IMAGE_CONTEXTS.MEDIUM, getOptimizedImageUrl)
const showNav = ref(false)
const editModalOpen = ref(false)
const addModalOpen = ref(false)
const fullSizeModalOpen = ref(false)
const fullSizeIndex = ref(0)
const editImageUrl = ref('')
const newImageUrl = ref('')
const localImages = ref([...props.images])

// Template refs
const editUrlInput = ref(null)
const addUrlInput = ref(null)

// Navigation methods
const selectImage = (index) => {
  selectedIndex.value = index
}

const prevImage = () => {
  if (displayImages.value.length <= 1) return
  selectedIndex.value =
    (selectedIndex.value - 1 + displayImages.value.length) %
    displayImages.value.length
}

const nextImage = () => {
  if (displayImages.value.length <= 1) return
  selectedIndex.value = (selectedIndex.value + 1) % displayImages.value.length
}

// Touch swipe navigation for mobile
const touchStartX = ref(0)
const touchStartY = ref(0)
const hasSwiped = ref(false)

const handleTouchStart = (e) => {
  if (e.touches.length !== 1) return
  touchStartX.value = e.touches[0].clientX
  touchStartY.value = e.touches[0].clientY
  hasSwiped.value = false
}

const handleTouchMove = (e) => {
  if (e.touches.length !== 1) return
  const currentX = e.touches[0].clientX
  const currentY = e.touches[0].clientY
  const deltaX = currentX - touchStartX.value
  const deltaY = currentY - touchStartY.value
  if (Math.abs(deltaX) > 10 && Math.abs(deltaX) > Math.abs(deltaY)) {
    hasSwiped.value = true
  }
}

const handleTouchEnd = (e) => {
  if (touchStartX.value === 0 && touchStartY.value === 0) return
  const touch = e.changedTouches?.[0]
  if (!touch) return
  const deltaX = touch.clientX - touchStartX.value
  const deltaY = touch.clientY - touchStartY.value
  const absX = Math.abs(deltaX)
  const absY = Math.abs(deltaY)
  const SWIPE_THRESHOLD = 40

  if (absX >= SWIPE_THRESHOLD && absX > absY) {
    hasSwiped.value = true
    if (deltaX < 0) {
      nextImage()
    } else {
      prevImage()
    }
  }

  touchStartX.value = 0
  touchStartY.value = 0
}

const handleTouchCancel = () => {
  touchStartX.value = 0
  touchStartY.value = 0
}

const handleImageClick = () => {
  if (hasSwiped.value) {
    hasSwiped.value = false
    return
  }
  openFullSizeModal()
}

// Thumbnail pagination
const thumbnailPage = ref(0)
const slideDirection = ref('left')

const totalThumbnailPages = computed(() =>
  Math.max(1, Math.ceil(displayImages.value.length / THUMBS_PER_PAGE))
)

const thumbnailPageStart = computed(() => thumbnailPage.value * THUMBS_PER_PAGE)

const pagedDisplayImages = computed(() =>
  displayImages.value.slice(thumbnailPageStart.value, thumbnailPageStart.value + THUMBS_PER_PAGE)
)

const pagedLocalImages = computed({
  get: () => localImages.value.slice(thumbnailPageStart.value, thumbnailPageStart.value + THUMBS_PER_PAGE),
  set: (newItems) => {
    const updated = [...localImages.value]
    updated.splice(thumbnailPageStart.value, newItems.length, ...newItems)
    localImages.value = updated
  }
})

const globalIndex = (localIdx) => thumbnailPageStart.value + localIdx

const prevThumbnailPage = () => {
  slideDirection.value = 'right'
  thumbnailPage.value = (thumbnailPage.value - 1 + totalThumbnailPages.value) % totalThumbnailPages.value
}

const nextThumbnailPage = () => {
  slideDirection.value = 'left'
  thumbnailPage.value = (thumbnailPage.value + 1) % totalThumbnailPages.value
}

const goToThumbnailPage = (page) => {
  if (page === thumbnailPage.value) return
  slideDirection.value = page > thumbnailPage.value ? 'left' : 'right'
  thumbnailPage.value = page
}

const visibleDotPages = computed(() => {
  const total = totalThumbnailPages.value
  if (total <= MAX_VISIBLE_DOTS) {
    return Array.from({ length: total }, (_, i) => i)
  }
  const half = Math.floor(MAX_VISIBLE_DOTS / 2)
  let start = thumbnailPage.value - half
  let end = start + MAX_VISIBLE_DOTS - 1
  if (start < 0) {
    start = 0
    end = MAX_VISIBLE_DOTS - 1
  } else if (end >= total) {
    end = total - 1
    start = end - MAX_VISIBLE_DOTS + 1
  }
  return Array.from({ length: MAX_VISIBLE_DOTS }, (_, i) => start + i)
})

const openEditModal = () => {
  editImageUrl.value = localImages.value[selectedIndex.value]
  editModalOpen.value = true
  nextTick(() => {
    editUrlInput.value?.focus()
  })
}

const closeEditModal = () => {
  editModalOpen.value = false
  editImageUrl.value = ''
}

const openFullSizeModal = () => {
  fullSizeIndex.value = selectedIndex.value
  fullSizeModalOpen.value = true
}

const closeFullSizeModal = () => {
  fullSizeModalOpen.value = false
}

const navigateFullSize = (direction) => {
  const newIndex = fullSizeIndex.value + direction
  if (newIndex >= 0 && newIndex < displayImages.value.length) {
    fullSizeIndex.value = newIndex
  }
}

const saveImageUrl = () => {
  if (editImageUrl.value) {
    const updatedImages = [...localImages.value]
    updatedImages[selectedIndex.value] = editImageUrl.value
    localImages.value = updatedImages
    emit('update:images', updatedImages)
  }
  closeEditModal()
}

const deleteImage = async () => {
  const { confirm } = useConfirm()
  if (await confirm('Are you sure you want to delete this image?')) {
    const indexToDelete = selectedIndex.value
    const updatedImages = localImages.value.filter((_, index) => index !== indexToDelete)

    if (selectedIndex.value >= updatedImages.length) {
      selectedIndex.value = Math.max(0, updatedImages.length - 1)
    }

    localImages.value = updatedImages
    emit('update:images', updatedImages)
    closeEditModal()
  }
}

const addNewImage = () => {
  newImageUrl.value = ''
  addModalOpen.value = true
  nextTick(() => {
    addUrlInput.value?.focus()
  })
}

const closeAddModal = () => {
  addModalOpen.value = false
  newImageUrl.value = ''
}

const saveNewImage = () => {
  if (newImageUrl.value) {
    const updatedImages = [...localImages.value, newImageUrl.value]
    selectedIndex.value = updatedImages.length - 1
    localImages.value = updatedImages
    emit('update:images', updatedImages)
  }
  closeAddModal()
}

const onDragEnd = () => {
  const selectedImageUrl = localImages.value[selectedIndex.value]
  const newSelectedIndex = localImages.value.findIndex(url => url === selectedImageUrl)

  if (newSelectedIndex !== -1) {
    selectedIndex.value = newSelectedIndex
  }

  emit('update:images', [...localImages.value])
}

// Watcher for external image changes
watch(() => props.images, (newImages) => {
  // Simple array comparison - if lengths differ or any URL differs, update
  if (newImages.length !== localImages.value.length ||
    newImages.some((url, i) => url !== localImages.value[i])) {
    localImages.value = [...newImages]
    thumbnailPage.value = 0

    if (selectedIndex.value >= newImages.length) {
      selectedIndex.value = Math.max(0, newImages.length - 1)
    }
  }
})

// Sync thumbnail page when main-image navigation moves selectedIndex off the current page
watch(selectedIndex, (index) => {
  const page = Math.floor(index / THUMBS_PER_PAGE)
  if (page !== thumbnailPage.value) {
    slideDirection.value = page > thumbnailPage.value ? 'left' : 'right'
    thumbnailPage.value = page
  }
})

// Clamp thumbnail page when images are deleted and total pages shrinks
watch(totalThumbnailPages, (total) => {
  if (thumbnailPage.value >= total) {
    thumbnailPage.value = Math.max(0, total - 1)
  }
})
</script>
<style scoped>
.enlarged-image-wrapper {
  width: 100%;
  margin-bottom: 1rem;
  position: relative;
  touch-action: pan-y;
}

.enlarged-image {
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  border-radius: var(--radius-10);
  background: var(--color-bg-tertiary);
  cursor: zoom-in;
}

.nav-button {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  background: var(--overlay-black-medium);
  border: none;
  color: var(--color-white);
  border-radius: var(--radius-full);
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0;
  transition: opacity var(--transition-normal);
  z-index: var(--z-raised);
}

@media (hover: none),
(max-width: 1024px) {
  .nav-button {
    display: none !important;
  }
}

.nav-button:hover {
  background: var(--overlay-black-heavy);
}

.nav-icon {
  width: 20px;
  height: 20px;
}

.enlarged-image-wrapper:hover .nav-button {
  opacity: 1;
}

.nav-button.left {
  left: var(--space-xs);
}

.nav-button.right {
  right: var(--space-xs);
}

.edit-button-overlay {
  position: absolute;
  top: var(--space-xs);
  right: var(--space-xs);
  z-index: var(--z-raised);
}

.thumbs-container {
  position: relative;
}

.thumbs-viewport {
  overflow: hidden;
  position: relative;
}

.thumbs-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: var(--space-xs);
  padding: var(--space-xs);
  border-radius: var(--radius-md);
}

.thumb-page-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  z-index: var(--z-raised);
  width: 28px;
  height: 28px;
  border: none;
  background: var(--overlay-black-medium);
  color: var(--color-white);
  border-radius: var(--radius-full);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0;
  transition: opacity var(--transition-normal), background var(--transition-normal);
}

.thumbs-container:hover .thumb-page-nav {
  opacity: 1;
}

.thumb-page-nav.left {
  left: var(--space-xs);
}

.thumb-page-nav.right {
  right: var(--space-xs);
}

.thumb-page-nav:hover:not(:disabled) {
  background: var(--overlay-black-heavy);
}

.thumb-page-nav:disabled {
  opacity: 0.3;
  cursor: default;
}

/* Thumbnail page slide transitions */
.slide-left-enter-active,
.slide-right-enter-active {
  transition: transform 0.25s ease;
}

.slide-left-leave-active,
.slide-right-leave-active {
  transition: transform 0.25s ease;
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
}

.slide-left-enter-from {
  transform: translateX(100%);
}

.slide-left-enter-to {
  transform: translateX(0);
}

.slide-left-leave-from {
  transform: translateX(0);
}

.slide-left-leave-to {
  transform: translateX(-100%);
}

.slide-right-enter-from {
  transform: translateX(-100%);
}

.slide-right-enter-to {
  transform: translateX(0);
}

.slide-right-leave-from {
  transform: translateX(0);
}

.slide-right-leave-to {
  transform: translateX(100%);
}

.thumb-wrapper {
  position: relative;
  cursor: pointer;
}

.draggable-container {
  display: contents;
}

.thumb-drag-handle {
  position: absolute;
  top: var(--space-xs);
  left: var(--space-xs);
  z-index: var(--z-floating);
}

.ghost-thumb {
  opacity: 0.5;
  background: var(--overlay-white-subtle);
  border: var(--border-width-md) dashed var(--color-gray-medium);
}

.thumb-image {
  width: 100%;
  aspect-ratio: 1/1;
  object-fit: cover;
  border-radius: var(--radius-10);
  box-shadow: var(--shadow-sm);
  background: var(--color-bg-secondary);
  transition: box-shadow var(--transition-normal);
}

.thumb-selected-overlay {
  position: absolute;
  inset: 0;
  background: var(--overlay-white-medium);
  border-radius: var(--radius-10);
  border: 2px solid var(--color-gray-light);
  pointer-events: none;
}

.add-image-placeholder {
  width: 100%;
  aspect-ratio: 1/1;
  background: var(--color-bg-secondary);
  border: 2px dashed var(--color-border-secondary);
  border-radius: var(--radius-10);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: var(--transition-normal);
}

.add-image-thumb:hover .add-image-placeholder {
  background: var(--overlay-white-subtle);
  border-color: var(--color-white);
}

.add-icon {
  font-size: var(--font-size-32);
  color: var(--color-gray-light);
}

.thumb-dots {
  display: flex;
  justify-content: center;
  gap: 6px;
  margin-top: var(--space-xs);
  align-items: center;
}

.thumb-dot {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--overlay-white-medium);
  cursor: pointer;
  transition: background var(--transition-normal);
}

.thumb-dot.active {
  background: var(--color-white);
}

.modal-buttons {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-md);
  margin-top: var(--space-sm);
}

.modal-content {
  width: 30vw;
  min-width: 400px;
}

@media (max-width: var(--breakpoint-sm)) {
  .thumbs-grid {
    grid-template-columns: repeat(2, 1fr) !important;
  }
}
</style>
