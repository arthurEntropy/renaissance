<template>
    <div class="chatlog-wrapper" :class="{ 'chatlog-wrapper--expanded': isExpanded }"
        :style="{ width: `${chatlogWidth}px`, '--bb-tracker-height': `${trackerHeight}px` }" @mousedown.stop>

        <!-- Resize handle (left edge drag) -->
        <div class="chatlog-resize-handle" @mousedown.stop.prevent="handleResizeMousedown" />

        <!-- Bane & Boon tracker: always anchored at the top of the chatlog -->
        <BaneBoonTracker />

        <!-- Fade wrapper: mask removed since tracker provides the defined top edge -->
        <div class="chatlog-fade-wrapper chatlog-fade-wrapper--no-mask">
            <div ref="scrollRef" class="chatlog-scroll" @wheel.stop>
                <!-- Spacer pushes entries to the bottom when content is short,
                     without blocking upward scroll when content overflows -->
                <div class="chatlog-spacer" />
                <div v-if="!displayedRollLog.length" class="chatlog-empty">
                    Roll results will appear here.
                </div>
                <template v-else>
                    <TransitionGroup name="chatlog-entry" tag="div" class="chatlog-entries">
                        <TabletopRollLogEntry v-for="entry in displayedRollLog" :key="entry.id" :entry="entry"
                            :portrait-url="resolveEntryPortraitUrl(entry)" :is-current-user-g-m="isCurrentUserGM"
                            :show-reroll="hoveredRerollEntryId === entry.id"
                            @hover="onEntryHover(entry)" @leave="hoveredRerollEntryId = null"
                            @reroll="handleRerollEntry(entry)"
                            @source-hover-enter="handleSourceHoverEnter(entry, $event)"
                            @source-hover-leave="handleSourceHoverLeave"
                            @die-enter="(die, event) => onDieEnter(entry, die, event)"
                            @die-leave="successHover = null" />
                    </TransitionGroup>
                </template>
            </div>
        </div>

        <!-- FAB: expand / collapse (visible on hover in collapsed mode, always in expanded) -->
        <div class="chatlog-fab-area" :class="{ 'chatlog-fab-area--expanded': isExpanded }">
            <FloatingActionButton v-if="!isExpanded" :variant="FAB_TYPES.COLLAPSE_ALL" :size="FAB_SIZES.SMALL"
                :visibility="FAB_VISIBILITIES.ALWAYS" class="chatlog-fab"
                @click.stop="emit('update:isExpanded', true)" />
            <FloatingActionButton v-else :variant="FAB_TYPES.EXPAND_ALL" :size="FAB_SIZES.SMALL"
                :visibility="FAB_VISIBILITIES.ALWAYS" class="chatlog-fab"
                @click.stop="emit('update:isExpanded', false)" />
        </div>
    </div>

    <!-- Success popup shown while hovering a ✨ die -->
    <SkillCheckSuccessPopup v-if="successHover" :success-count="successHover.successCount"
        :pointer="successHover.pointer" :character="successHover.character" hover @close="successHover = null" />
</template>

<script setup>
import { ref, computed, nextTick, watch, onMounted, onUnmounted } from 'vue'
import FloatingActionButton from '@/components/ui/buttons/FloatingActionButton.vue'
import BaneBoonTracker from '@/components/features/campaigns/BaneBoonTracker.vue'
import TabletopRollLogEntry from '@/components/features/tabletop/TabletopRollLogEntry.vue'
import { useTabletopChatlogState } from '@/composables/useTabletopChatlogState'
import { useTabletopChatlogActions } from '@/composables/useTabletopChatlogActions'
import { FAB_TYPES, FAB_SIZES, FAB_VISIBILITIES } from '@/constants/fab'
import { useAbilitiesStore } from '@/stores/abilitiesStore'
import { useEquipmentStore } from '@/stores/equipmentStore'
import { useConceptsStore } from '@/stores/conceptsStore'
import { useKeepingStore } from '@/stores/keepingStore'
import SkillCheckSuccessPopup from '@/components/features/characterSheet/diceBox/SkillCheckSuccessPopup.vue'
import { getOptimizedImageUrl } from '@/utils/imageOptimization'
import { MIDJOURNEY_IMAGE_CONTEXTS } from '@shared/constants/artConstants.js'

const props = defineProps({
    rollLog: {
        type: Array,
        default: () => [],
    },
    isExpanded: {
        type: Boolean,
        default: false,
    },
})

const emit = defineEmits(['update:isExpanded'])

const abilitiesStore = useAbilitiesStore()
const equipmentStore = useEquipmentStore()
const conceptsStore = useConceptsStore()
const keepingStore = useKeepingStore()
const {
    successHover,
    isCurrentUserGM,
    resolveCharacterById,
    canRerollEntry,
    handleRerollEntry,
    handleSourceHoverEnter,
    handleSourceHoverLeave,
    onDieEnter,
} = useTabletopChatlogActions()

/**
 * The subset of rollLog entries that should be displayed to the current user.
 * Non-GMs only see entries whose character token was visible at the time the
 * roll was made (wasTokenVisible). Undefined is treated as visible for
 * backward compatibility with entries created before this field was added.
 */
const displayedRollLog = computed(() => {
    if (isCurrentUserGM.value) return props.rollLog
    return props.rollLog.filter(entry => entry.wasTokenVisible !== false)
})

// ── Reroll ─────────────────────────────────────────────────────────────────────

/** ID of the chatlog entry whose dice row is currently hovered for reroll. */
const hoveredRerollEntryId = ref(null)

function onEntryHover(entry) {
    if (canRerollEntry(entry)) hoveredRerollEntryId.value = entry.id
}

// ── Expand / collapse ────────────────────────────────────────────────────────

const scrollRef = ref(null)

// ── Width resize ─────────────────────────────────────────────────────────────

const DEFAULT_WIDTH = 280
const MIN_WIDTH = 200
const MAX_WIDTH = 560

const chatlogWidth = ref(DEFAULT_WIDTH)

// Height of the BaneBoonTracker (aspect ratio 4:1 relative to chatlog width)
const trackerHeight = computed(() => Math.round(chatlogWidth.value / 4))

// Keep shared state in sync so TabletopActiveAbilitiesBar can position itself
const { chatlogWidth: _sharedChatlogWidth, chatlogExpanded: _sharedChatlogExpanded } = useTabletopChatlogState()
watch(chatlogWidth, (w) => { _sharedChatlogWidth.value = w }, { immediate: true })
watch(() => props.isExpanded, (v) => { _sharedChatlogExpanded.value = v }, { immediate: true })

let _resizeStartX = 0
let _resizeStartWidth = 0

function handleResizeMousedown(e) {
    _resizeStartX = e.clientX
    _resizeStartWidth = chatlogWidth.value
    window.addEventListener('mousemove', handleResizeMousemove)
    window.addEventListener('mouseup', handleResizeMouseup)
}

function handleResizeMousemove(e) {
    const dx = _resizeStartX - e.clientX // drag left → increase width
    chatlogWidth.value = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, _resizeStartWidth + dx))
}

function handleResizeMouseup() {
    window.removeEventListener('mousemove', handleResizeMousemove)
    window.removeEventListener('mouseup', handleResizeMouseup)
}

onUnmounted(() => {
    window.removeEventListener('mousemove', handleResizeMousemove)
    window.removeEventListener('mouseup', handleResizeMouseup)
})

// ── Auto-scroll when new entries arrive ──────────────────────────────────────

onMounted(async () => {
    await nextTick()
    const el = scrollRef.value
    if (el) el.scrollTop = el.scrollHeight

    // Pre-fetch data needed to resolve source-name hover previews. Checks guard
    // against empty collections to avoid redundant network requests when these
    // stores were already populated by another page in the same session.
    const fetches = []
    if (!abilitiesStore.abilities?.length) {
        fetches.push(abilitiesStore.fetch())
    }
    if (!equipmentStore.equipment?.length) {
        fetches.push(equipmentStore.fetch())
    }
    // Concepts (ancestries, cultures, mestieri, etc.) supply source card
    // backgrounds via sourcesStore.getSourceById; fetch only when empty.
    if (!conceptsStore.ancestries?.length) {
        fetches.push(conceptsStore.fetch())
    }
    // Keeping data is needed to resolve the background image and badge cost
    // for equipment preview cards (equipment with a keeping level but no source).
    if (!keepingStore.items?.length) {
        fetches.push(keepingStore.fetch())
    }
    if (fetches.length) await Promise.all(fetches)
})

watch(() => displayedRollLog.value[displayedRollLog.value.length - 1]?.id, async (newId) => {
    if (!newId) return
    const el = scrollRef.value
    if (!el) return
    await nextTick()
    requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight
    })
})

// ── Display helpers ───────────────────────────────────────────────────────────

/** Falls back to the characters store when the stored portrait URL is missing. */
function resolveEntryPortraitUrl(entry) {
    const url = entry.portraitUrl || resolveCharacterById(entry.characterId)?.portraitUrl
    return getOptimizedImageUrl(url, MIDJOURNEY_IMAGE_CONTEXTS.THUMBNAIL) || null
}

</script>

<style scoped>
/* ── Outer wrapper ───────────────────────────────────────────────────────────── */
.chatlog-wrapper {
    position: absolute;
    right: 0;
    /* Sit above the teleported toolbar; falls back to 0 on non-tabletop pages */
    bottom: calc(var(--vtt-toolbar-height, 0px) - 1px);
    /* Normal: bottom half of canvas-container, minus toolbar */
    height: 50%;
    display: flex;
    flex-direction: column;
    pointer-events: auto;
    /* Show FAB on wrapper hover */
    --fab-opacity: 0;
    z-index: var(--z-interactive);
}

.chatlog-wrapper:hover {
    --fab-opacity: 1;
}

.chatlog-wrapper--expanded {
    /* Full height minus toolbar so we don't overflow at the top */
    height: calc(100% - var(--vtt-toolbar-height, 0px) - var(--nav-height));
    --fab-opacity: 1;
}

/* ── Resize handle (anchored to the left edge of the wrapper) ─────────────── */
.chatlog-resize-handle {
    position: absolute;
    left: -4px;
    top: 0;
    height: 100%;
    width: 8px;
    cursor: ew-resize;
    z-index: var(--z-interactive);
    border-radius: var(--radius-full);
    transition: background var(--transition-fast);
}

.chatlog-resize-handle:hover {
    background: var(--overlay-white-medium);
}

/* ── Fade wrapper (applies gradient mask in collapsed state) ─────────────────── */
.chatlog-fade-wrapper {
    flex: 1;
    overflow: hidden;
    /* Fully opaque except for the top 50px which fades to transparent.
       This keeps recent entries fully visible while gently masking the
       uppermost edge of the collapsed log. */
    -webkit-mask-image: linear-gradient(to bottom, transparent 0px, black 100px);
    mask-image: linear-gradient(to bottom, transparent 0px, black 100px);
}

.chatlog-fade-wrapper--no-mask {
    -webkit-mask-image: none;
    mask-image: none;
}

/* ── Scrollable entry list ───────────────────────────────────────────────────── */
.chatlog-scroll {
    height: 100%;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--overlay-white-medium) transparent;
    padding: 0 var(--space-md) var(--space-md) var(--space-md);
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
    background: linear-gradient(to top,
            var(--overlay-black-heavy) 0%,
            rgba(0, 0, 0, 0.75) 100%);
}

/* Spacer: grows to fill available space when entries are few,
   so entries sit at the bottom. Doesn't block upward scroll when entries overflow. */
.chatlog-spacer {
    flex: 1;
    min-height: 0;
}

.chatlog-scroll::-webkit-scrollbar {
    width: 4px;
}

.chatlog-scroll::-webkit-scrollbar-track {
    background: transparent;
}

.chatlog-scroll::-webkit-scrollbar-thumb {
    background: var(--overlay-white-medium);
    border-radius: var(--radius-full);
}

/* Add spacer to the bottom of the scroll area so that the last entry isn't flush against the bottom edge */
.chatlog-scroll::after {
    content: '';
    display: block;
    height: var(--space-md);
}

/* ── Empty state ─────────────────────────────────────────────────────────────── */
.chatlog-empty {
    font-size: var(--font-size-12);
    color: var(--color-text-secondary);
    text-align: center;
    padding: var(--space-lg) 0;
}

/* ── Entry ───────────────────────────────────────────────────────────────────── */
/* TransitionGroup renders this div as the container for animated entries */
.chatlog-entries {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
}

/* ── FAB area ─────────────────────────────────────────────────────────────────── */
.chatlog-fab-area {
    position: absolute;
    /* In collapsed state: just below the BaneBoon tracker */
    top: var(--bb-tracker-height, 0px);
    left: 50%;
    transform: translateX(-50%);
    z-index: var(--z-interactive);
    transition: top var(--transition-normal);
    pointer-events: none;
    /* the button itself handles clicks */
}

.chatlog-fab-area--expanded {
    top: var(--nav-height);
}

.chatlog-fab {
    opacity: var(--fab-opacity);
    pointer-events: auto;
    transition: opacity var(--transition-normal);
}

</style>
