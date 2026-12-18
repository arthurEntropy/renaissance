<template>
    <div class="tabletop-root" @wheel.prevent="handleWheel" @contextmenu.prevent>
        <div v-if="saveError" role="alert">
            {{ saveError }} <button type="button" @click="retrySave">Retry save</button>
        </div>
        <div v-if="rollSaveError" role="alert">
            {{ rollSaveError }} <button type="button" @click="retryRolls">Retry rolls</button>
        </div>
        <div v-if="clearLogError" role="alert">
            {{ clearLogError }} <button type="button" @click="clearRollLog">Retry clear</button>
        </div>
        <div v-if="groupsSaveError" role="alert">
            {{ groupsSaveError }} <button type="button" @click="persistCombatGroups">Retry save</button>
        </div>

        <!-- Canvas Container -->
        <div class="canvas-container" :class="{ 'is-panning': isPanning }"
            :style="[canvasCursorStyle, !isGM && { '--vtt-toolbar-height': '0px' }]" ref="canvasContainerRef"
            @mousedown="handleCanvasContainerMousedown" @dragover="handleDragOver" @dragleave="handleDragLeave"
            @drop="handleDrop">

            <!-- Grid overlay (always visible, tracks canvas transform) -->
            <div class="canvas-grid" :style="canvasGridStyle" />

            <!-- The transform plane -->
            <div class="canvas" :style="[canvasTransformStyle, canvasSizeStyle]">

                <!-- Background map image -->
                <div v-if="backgroundImage" class="canvas-bg-layer"
                    :style="{ clipPath: `inset(-${backgroundImage.reflectionEnabled ? reflectionExtent : 0}%)` }">
                    <template v-if="backgroundImage.reflectionEnabled">
                        <div v-for="tile in reflectionTiles" :key="`${tile.x},${tile.y}`" class="canvas-bg-tile"
                            :style="{ left: `${tile.x * 100}%`, top: `${tile.y * 100}%`, maskImage: reflectionMask(tile.x, reflectionExtent, 'x') }">
                            <div class="canvas-bg-tile-mask"
                                :style="{ maskImage: reflectionMask(tile.y, reflectionExtent, 'y') }">
                                <img :src="backgroundImage.url" class="canvas-bg-image"
                                    :style="{ transform: `scale(${tile.x ? -1 : 1}, ${tile.y ? -1 : 1})` }"
                                    alt="" draggable="false" />
                            </div>
                        </div>
                    </template>
                    <img :src="backgroundImage.url" class="canvas-bg-image" alt="" draggable="false" />
                </div>

                <!-- Persistent radius areas: inside .canvas so they sit above the map
                     but below tokens (canvas-items each have z-index ≥ 1). -->
                <TabletopRadiusAreaOverlay :areas="radiusAreasWithZIndex" :transform="transform" :grid-size="gridSize"
                    :selected-area-id="selectedRadiusAreaId" :editing-area-id="editingRadiusAreaId"
                    :hovered-area-id="hoveringRadiusAreaId" :hovered-canvas-pos="hoveredCanvasPos"
                    @select="onRadiusAreaSelect($event)" @deselect="selectedRadiusAreaId = null"
                    @resize-start="(e) => { clearBubbles(); beginRadiusResize(e) }"
                    @move-start="(...args) => { clearBubbles(); beginAreaMove(...args) }"
                    @set-color="(id, color) => setRadiusAreaColor(id, color)"
                    @set-label="(id, label) => setRadiusAreaLabel(id, label)"
                    @remove-area="_removeRadiusArea($event)" />

                <!-- Canvas tokens -->
                <div v-for="item in displayCanvasItems" :key="item.id" class="canvas-item edit-hover-area"
                    :ref="(el) => registerTokenRef(item.id, el)"
                    :class="{ 'is-dragging': isDragging(item.id), 'is-hidden-token': item.isHidden }"
                    :style="{ transform: `translate(${item.x}px, ${item.y}px)`, left: `${halfTokenOffsetPixels.get(item.id)?.x ?? 0}px`, top: `${halfTokenOffsetPixels.get(item.id)?.y ?? 0}px`, zIndex: item.size === 0.5 ? halfTokenZBase + (item.zIndex ?? 0) : item.zIndex }"
                    @mousedown="(e) => { clearBubbles(); handleTokenMousedown(item, e); handleTokenRightClick(item, e); handleTokenCmdClick(item, e) }"
                    @dblclick="(e) => handleTokenDoubleClick(item, e)">
                    <TabletopToken :name="item.name" :portrait-url="item.portraitUrl" :is-beast="item.isBeast"
                        :is-npc="item.isNpc" :size="item.size" :grid-size="gridSize" :is-selected="isSelected(item.id)"
                        :in-engagement="isCharacterInEngagement(item)" />
                    <TabletopTokenInfoArea
                        v-if="singleSelectedToken?.id === item.id && canViewTokenInfo && !activeBubbles[item.id]"
                        :style="item.size === 0.5 ? { bottom: `calc(100% + ${halfTokenOffsetPixels.get(item.id)?.y ?? 0}px)` } : null"
                        :character="singleSelectedCharacter" :can-edit="canEditTokenInfo"
                        :is-in-engagement="canSpectateSelectedToken" :can-toggle-visibility="isGM" :cmd-held="isCmdHeld"
                        :is-hidden="item.isHidden ?? false" @expand="openCharacterSheetPopup"
                        @spectate="openSpectatePopup" @character-saved="onCharacterSaved"
                        @toggle-visibility="toggleTokenVisibility" />
                </div>

                <!-- Roll speech bubbles (one per canvas item that has an active roll) -->
                <TabletopRollBubble v-for="(bubble, itemId) in visibleActiveBubbles" :key="itemId" :entry="bubble.entry"
                    :expanded="bubble.expanded" :canvas-item-x="(canvasItemById(itemId)?.x ?? 0) + (halfTokenOffsetPixels.get(itemId)?.x ?? 0)"
                    :canvas-item-y="canvasItemById(itemId)?.y ?? 0"
                    :token-px="(canvasItemById(itemId)?.size ?? 1) * gridSize"
                    :is-beast="canvasItemById(itemId)?.isBeast ?? false"
                    :is-npc="canvasItemById(itemId)?.isNpc ?? false" @toggle-expand="toggleBubbleExpanded(itemId)"
                    @dismiss="dismissBubble(itemId)" />

                <!-- Rubber-band selection rect -->
                <div v-if="isSelecting && selectionRectCanvas" class="selection-rect" :style="{
                    left: `${Math.min(selectionRectCanvas.x1, selectionRectCanvas.x2)}px`,
                    top: `${Math.min(selectionRectCanvas.y1, selectionRectCanvas.y2)}px`,
                    width: `${Math.abs(selectionRectCanvas.x2 - selectionRectCanvas.x1)}px`,
                    height: `${Math.abs(selectionRectCanvas.y2 - selectionRectCanvas.y1)}px`,
                }" />

                <!-- Ghost tokens (drag preview – snapped to grid) -->
                <div v-for="ghost in activeGhosts" :key="`${ghost.x}-${ghost.y}-${ghost.name}`"
                    class="canvas-item canvas-item--ghost"
                    :style="{ transform: `translate(${ghost.x}px, ${ghost.y}px)`, zIndex: 9999 }">
                    <TabletopToken :name="ghost.name" :portrait-url="ghost.portraitUrl" :is-beast="ghost.isBeast"
                        :is-npc="ghost.isNpc" :size="ghost.size" :grid-size="gridSize" :is-ghost="true" />
                </div>
            </div>

            <!-- Measurement overlays: one per dragged token, or the single canvas-mode overlay -->
            <template v-if="isMeasuring && measureTracks.length > 0">
                <TabletopMeasurementOverlay v-for="(track, i) in measureTracks" :key="`track-${i}`"
                    :waypoints="track.waypoints" :current-point="track.currentPoint" :transform="transform"
                    :grid-size="gridSize" :exact-mode="isCmdHeld" :token-size="track.size" :show-paths="showPaths" />
            </template>
            <TabletopMeasurementOverlay v-else-if="isMeasuring" :waypoints="measureWaypoints"
                :current-point="measureCurrent" :transform="transform" :grid-size="gridSize" :exact-mode="isCmdHeld"
                :token-size="1" :show-paths="showPaths" />

            <!-- Radius measurement overlay -->
            <TabletopRadiusMeasurementOverlay v-if="isRadiusMeasuring && radiusOrigin && radiusCurrent"
                :origin="radiusOrigin" :current-point="radiusCurrent" :transform="transform" :grid-size="gridSize"
                :snap-enabled="isShiftHeld" />

            <!-- Roll chatlog (bottom-right corner, above toolbar) -->
            <TabletopChatlog :roll-log="rollLog" :is-expanded="rollLogExpanded"
                @update:is-expanded="setRollLogExpanded" />

            <!-- Multi-token roll context menu (GM only, shown on right-click with multiple tokens selected) -->
            <TabletopTokenContextMenu v-if="tokenContextMenuVisible" :anchor-position="tokenContextMenuPosition"
                @roll="executeMultiRoll" @close="tokenContextMenuVisible = false" />
        </div>

        <!-- Bottom Toolbar – teleported to body so it stacks above PinnedTokensContainer (z-badge) -->
        <Teleport to="body">
            <div v-if="isGM" class="tabletop-toolbar-portal">
                <TabletopToolbar :scale="transform.scale" :grid-size="gridSize" :item-count="canvasItems.length"
                    :can-undo="canUndo" :can-redo="canRedo" :has-background="!!backgroundImage" :grid-color="gridColor"
                    :grid-opacity="gridOpacity" :is-g-m="campaignStore.isGMInActiveCampaign"
                    :tabletops="campaignStore.tabletops" :current-tabletop-id="tabletopId"
                    :active-tabletop-id="campaignStore.activeCampaign?.activeTabletopId ?? null"
                    :current-tabletop-name="currentTabletopName" :map-scale="mapScale"
                    :reflection-enabled="backgroundImage?.reflectionEnabled ?? false"
                    :reflection-extent="reflectionExtent"
                    :current-background-url="backgroundImage?.url ?? ''" @zoom-in="adjustZoom(1.2)"
                    @zoom-out="adjustZoom(1 / 1.2)" @increase-grid="increaseGridSize" @decrease-grid="decreaseGridSize"
                    @increase-map-scale="increaseMapScale" @decrease-map-scale="decreaseMapScale" @clear-all="clearAll"
                    @undo="undo" @redo="redo" @set-background="setBackgroundImage"
                    @clear-background="clearBackgroundImage" @update-grid-color="setGridColor"
                    @update-reflection-enabled="setReflectionEnabled" @update-reflection-extent="setReflectionExtent"
                    @update-grid-opacity="setGridOpacity" @toggle-active-tabletop="handleToggleActiveTabletop"
                    @switch-tabletop="handleSwitchTabletop" @clear-log="clearRollLog" />
            </div>
        </Teleport>

        <!-- Character sheet popup (opened from token info area expand button) -->
        <!-- Teleport to body so this component never creates a second root node (fragment),
             which would trigger Vue's "runtime directive on non-element root" warning. -->
        <Teleport to="body">
            <CharacterSheetPopup v-if="charSheetPopupOpen && charSheetPopupCharacter"
                :character="charSheetPopupCharacter" @close="charSheetPopupOpen = false"
                @character-saved="onCharacterSaved" />
        </Teleport>

        <!-- Engagement spectate popup (read-only view of another character's engagement) -->
        <Teleport to="body">
            <EngagementRollModal v-if="spectatePopupOpen && spectateCharacter && spectateSessionId"
                :spectator-character="spectateCharacter" :spectator-session-id="spectateSessionId"
                @close="closeSpectatePopup" />
        </Teleport>

        <!-- Active-abilities bar: one container per character with active abilities,
             stacked right-to-left across the top of the canvas. Visible to all users. -->
        <Teleport to="body">
            <TabletopActiveAbilitiesBar :canvas-items="displayCanvasItems" />
        </Teleport>
    </div>
</template>

<script setup>
import { computed, nextTick, ref, watch, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useCampaignStore } from '@/stores/campaignStore'
import { useAuthStore } from '@/stores/authStore'
import { useCharactersStore } from '@/stores/charactersStore'
import { useUserStore } from '@/stores/userStore'
import { useTabletopCanvas } from '@/composables/useTabletopCanvas'
import TabletopToken from '@/components/features/tabletop/TabletopToken.vue'
import TabletopToolbar from '@/components/features/tabletop/TabletopToolbar.vue'
import TabletopMeasurementOverlay from '@/components/features/tabletop/TabletopMeasurementOverlay.vue'
import TabletopRadiusMeasurementOverlay from '@/components/features/tabletop/TabletopRadiusMeasurementOverlay.vue'
import TabletopRadiusAreaOverlay from '@/components/features/tabletop/TabletopRadiusAreaOverlay.vue'
import TabletopTokenInfoArea from '@/components/features/tabletop/TabletopTokenInfoArea.vue'
import CharacterSheetPopup from '@/components/features/tabletop/CharacterSheetPopup.vue'
import TabletopChatlog from '@/components/features/tabletop/TabletopChatlog.vue'
import TabletopRollBubble from '@/components/features/tabletop/TabletopRollBubble.vue'
import TabletopTokenContextMenu from '@/components/features/tabletop/TabletopTokenContextMenu.vue'
import EngagementRollModal from '@/components/features/characterSheet/rollModal/EngagementRollModal.vue'
import TabletopActiveAbilitiesBar from '@/components/features/tabletop/TabletopActiveAbilitiesBar.vue'
import { useTabletopRollLog } from '@/composables/useTabletopRollLog'
import { useTabletopSync } from '@/composables/useTabletopSync'
import { useTabletopSharedCanvas } from '@/composables/useTabletopSharedCanvas'
import { useEngagementSession, engagedCharacterIds } from '@/composables/useEngagementSession'
import { useCharacterContextStore } from '@/stores/characterContextStore'
import { useRollsStore } from '@/stores/rollsStore'
import { isBeastInstance } from '@/utils/characterTypeGuards'
import { getHalfTokenOffsets } from '@/utils/tabletopTokenLayout'
import { clampReflectionExtent, reflectionMask } from '@/utils/tabletopReflection'
import { reloadForTabletopConflict } from '@/utils/tabletopConflict'
import InitiativeRollService from '@/services/rolls/initiativeRollService'
import InjuryRollService from '@/services/rolls/injuryRollService'
import SkillCheckService from '@/services/rolls/skillCheckService'
import { findSkillById } from '@/utils/characterKeyUtils'
import radiusCursorUrl from '@/assets/icons/cursor/radius.png'
import rulerCursorUrl from '@/assets/icons/cursor/ruler.png'

const route = useRoute()
const router = useRouter()
const campaignStore = useCampaignStore()
const authStore = useAuthStore()
const charactersStore = useCharactersStore()
const userStore = useUserStore()
const characterContextStore = useCharacterContextStore()

const campaignSlug = computed(() => route.params.slug)
const tabletopId = computed(() => route.params.tabletopId)
const campaign = computed(() => campaignStore.getBySlug(campaignSlug.value))
const campaignId = computed(() => campaign.value?.id)

const currentTabletopName = computed(() => {
    const id = tabletopId.value
    if (!id) return ''
    return campaignStore.tabletops.find((t) => t.id === id)?.name ?? ''
})

const {
    canvasContainerRef,
    canvasItems,
    transform,
    backgroundImage,
    gridSize,
    gridColor,
    gridOpacity,
    canvasTransformStyle,
    canvasGridStyle,
    canvasSizeStyle,
    activeGhosts,
    canUndo,
    canRedo,
    undo,
    redo,
    selectedIds,
    isSelected,
    isDragging,
    isDragActive,
    isPanning,
    isSelecting,
    selectionRectCanvas,
    isMeasuring,
    measureTracks,
    measureWaypoints,
    measureCurrent,
    isCmdHeld,
    isShiftHeld,
    isAltHeld,
    isRadiusMeasuring,
    radiusOrigin,
    radiusCurrent,
    registerTokenRef,
    handleWheel,
    handleContainerMousedown,
    handleTokenMousedown,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    adjustZoom,
    increaseGridSize,
    decreaseGridSize,
    mapScale,
    increaseMapScale,
    decreaseMapScale,
    setBackgroundImage,
    clearBackgroundImage,
    setReflectionEnabled,
    setReflectionExtent,
    setGridColor,
    setGridOpacity,
    showPaths,
    radiusAreas,
    selectedRadiusAreaId,
    editingRadiusAreaId,
    hoveringRadiusAreaId,
    hoveredCanvasPos,
    removeRadiusArea: _removeRadiusArea,
    setRadiusAreaColor,
    setRadiusAreaLabel,
    beginRadiusResize,
    beginAreaMove,
    bringRadiusAreaToFront,
    setTokenVisibility,
    clearAll,
    loadState,
    saveState,
    recordSnapshot,
    rollLog,
    rollLogVersion,
    rollLogExpanded,
    setRollLogExpanded,
    clearRollLog,
    clearLogError,
    applyExternalState,
    saveError,
    retrySave,
} = useTabletopCanvas(campaignId, tabletopId, {
    onStateSaved: (snapshot) => broadcastStateUpdate(snapshot),
})

// ─── Real-time sync ──────────────────────────────────────────────────────────
// broadcastStateUpdate is called by useTabletopCanvas after each successful save.
// It must be defined before the canvas composable call above; here we provide a
// stable reference via a forwarding wrapper so the closure is valid at call time.
// (useTabletopSync sets up the socket join and returns the actual broadcast fn.)
let _broadcastStateUpdateRef = null
function broadcastStateUpdate(snapshot) {
    _broadcastStateUpdateRef?.(snapshot)
}

// Prevents the [pinnedGroups, isInitiativeActive] watch from re-saving when we are
// in the process of applying combat-group data received from the socket. Without
// this guard, every socket echo triggers another save+broadcast, creating a loop.
let _applyingExternalCombatGroups = false
let _combatGroupsSaveTimer = null
let _combatGroupsRevision = 0
let _combatGroupsDirty = false
let _combatGroupsSaving = false
const groupsSaveError = ref('')

// Wraps the canvas applyExternalState to also handle combat-group order and
// initiative-active flag that the GM broadcasts after sorting or cycling.
function handleExternalState(snapshot) {
    if (_combatGroupsDirty || _combatGroupsSaving) {
        if (snapshot.revision > _combatGroupsRevision) {
            reloadForTabletopConflict()
            return
        }
        const { combatGroups, isInitiativeActive, ...canvasSnapshot } = snapshot
        applyExternalState(canvasSnapshot)
        return
    }
    if (!applyExternalState(snapshot)) return
    const hasCombatGroupData = Array.isArray(snapshot.combatGroups) || snapshot.isInitiativeActive != null
    if (hasCombatGroupData) {
        _applyingExternalCombatGroups = true
    }
    if (Array.isArray(snapshot.combatGroups)) {
        // Re-fetch campaign characters if any combatant IDs can't be resolved locally.
        // Covers the case where characters (e.g. beast instances) were created in
        // another browser session after this browser's initial campaignCharacters load.
        if (campaignId.value) {
            const allIds = snapshot.combatGroups.flatMap(g =>
                (g.combatants || []).map(c => c.characterId).filter(Boolean)
            )
            const hasUnknown = allIds.some(id =>
                !charactersStore.getById(id) &&
                !campaignStore.campaignCharacters.find(c => c.id === id)
            )
            if (hasUnknown) {
                campaignStore.fetchCampaignCharacters(campaignId.value)
            }
        }
        characterContextStore.setGroupsFromTabletop(snapshot.combatGroups)
    }
    if (snapshot.isInitiativeActive != null) {
        characterContextStore.setIsInitiativeActive(snapshot.isInitiativeActive)
    }
    if (hasCombatGroupData) {
        // nextTick must be called AFTER the reactive changes above so that Vue's
        // flush promise (currentFlushPromise) is already scheduled when we chain
        // onto it. If called before, resolvedPromise.then() fires the reset
        // microtask ahead of the flush, clearing the flag before the watcher runs.
        nextTick(() => { _applyingExternalCombatGroups = false })
    }
}

// When the GM changes the active tabletop, redirect all viewers to that tabletop.
function handleActiveTabletopChanged({ activeTabletopId }) {
    if (!activeTabletopId || !campaignSlug.value) return
    // Don't redirect if we're already on the active tabletop
    if (tabletopId.value === activeTabletopId) return
    // Update local campaign store so the active badge reflects the change
    const campaign = campaignStore.getBySlug(campaignSlug.value)
    if (campaign) {
        campaignStore.upsertCampaign({ ...campaign, activeTabletopId })
    }
    router.push(`/campaigns/${campaignSlug.value}/tabletop/${activeTabletopId}`)
}

const { broadcastStateUpdate: _syncBroadcast, broadcastCharacterUpdate, announceActiveTabletopChanged } = useTabletopSync({
    tabletopId,
    campaignId,
    applyExternalState: handleExternalState,
    onActiveTabletopChanged: handleActiveTabletopChanged,
})
_broadcastStateUpdateRef = _syncBroadcast

// ─── Shared canvas bridge (features: visibility, group sync, placement) ───────
const sharedCanvas = useTabletopSharedCanvas()
sharedCanvas.init(canvasItems, saveState, recordSnapshot, { isWorldMap: false })
watch(canvasItems, (items) => {
    // Removing a token from the canvas no longer cascades to group membership.
    sharedCanvas.syncFromCanvas(items)
}, { immediate: true, deep: true })

// ─── Roll log + speech bubbles ───────────────────────────────────────────────
const {
    activeBubbles,
    rollSaveError,
    retryRolls,
    clearBubbles,
    toggleBubbleExpanded,
    dismissBubble,
} = useTabletopRollLog({
    canvasItems,
    rollLog,
    rollLogVersion,
    tabletopId,
    campaignId,
})

// Look up a canvas item by its canvas-item id (for bubble positioning)
const canvasItemById = (id) => canvasItems.value.find((i) => i.id === id) ?? null

// Only show speech bubbles for tokens the current user can actually see.
// GMs see all bubbles; non-GM players see only bubbles for non-hidden tokens.
const visibleActiveBubbles = computed(() => {
    if (isGM.value) return activeBubbles.value
    const result = {}
    for (const [itemId, bubble] of Object.entries(activeBubbles.value)) {
        const item = canvasItems.value.find((i) => i.id === itemId)
        if (!item?.isHidden) result[itemId] = bubble
    }
    return result
})

// Wrap the canvas container mousedown to also clear bubbles on canvas clicks (including measurements).
// Speech bubble components call @mousedown.stop, so clicks on bubbles won't reach here.
function handleCanvasContainerMousedown(e) {
    handleContainerMousedown(e)
    clearBubbles()
}

// Newer areas are later in the array = rendered on top (DOM order stacking)
const radiusAreasWithZIndex = computed(() => radiusAreas.value)

// Custom cursor: grabbing while dragging; ruler/radius when shift modifiers held;
// copy (+) cursor when Alt is held during radius measurement to indicate commit-on-release
const canvasCursorStyle = computed(() => {
    if (isDragActive.value) return { cursor: 'grabbing' }
    if (isShiftHeld.value && isCmdHeld.value) return { cursor: `url('${radiusCursorUrl}') 8 8, crosshair` }
    if (isShiftHeld.value) return { cursor: `url('${rulerCursorUrl}') 8 8, crosshair` }
    if (isAltHeld.value && isRadiusMeasuring.value) return { cursor: 'copy' }
    return {}
})

const onRadiusAreaSelect = (id) => {
    clearBubbles()
    selectedRadiusAreaId.value = id
    bringRadiusAreaToFront(id)
}

// Whether the current user is GM or admin
const isGM = computed(() => campaignStore.isGMInActiveCampaign || authStore.isAdmin)

// ─── Multi-token roll context menu (GM only) ─────────────────────────────────
const rollsStore = useRollsStore()
const tokenContextMenuVisible = ref(false)
const tokenContextMenuPosition = ref({ x: 0, y: 0 })

function resolveCharacterById(id) {
    if (!id) return null
    return charactersStore.getById(id)
        ?? campaignStore.campaignCharacters.find(c => c.id === id)
        ?? null
}

function handleTokenRightClick(item, e) {
    if (e.button !== 2) return
    if (!isGM.value) return
    if (selectedIds.value.size < 2 || !isSelected(item.id)) return
    // Prevent the right-click from reaching the canvas container (which would start panning)
    e.stopPropagation()
    tokenContextMenuPosition.value = { x: e.clientX, y: e.clientY }
    tokenContextMenuVisible.value = true
}

function executeMultiRoll({ type, skillKey }) {
    tokenContextMenuVisible.value = false
    for (const itemId of selectedIds.value) {
        const item = canvasItems.value.find(i => i.id === itemId)
        if (!item?.characterId) continue
        const character = resolveCharacterById(item.characterId)
        if (!character) continue
        let rollResult = null
        if (type === 'initiative') {
            rollResult = InitiativeRollService.makeInitiativeRoll(character)
        } else if (type === 'injury') {
            rollResult = InjuryRollService.makeInjuryRoll(character)
        } else if (type === 'skill' && skillKey) {
            const skill = findSkillById(character.skills, skillKey)
            if (!skill) continue
            rollResult = SkillCheckService.makeSkillCheck(skill, character, null)
        }
        if (rollResult) {
            rollsStore.setRollForCharacter(rollResult, character.id)
        }
    }
}

// Tokens visible to the current user: GMs see all tokens (hidden ones dimmed),
// players only see tokens that are not hidden.
const displayCanvasItems = computed(() => {
    if (isGM.value) return canvasItems.value
    return canvasItems.value.filter(item => !item.isHidden)
})

const reflectionTiles = [-1, 0, 1].flatMap(y =>
    [-1, 0, 1].filter(x => x || y).map(x => ({ x, y })))
const reflectionExtent = computed(() => clampReflectionExtent(backgroundImage.value?.reflectionExtent))

const halfTokenZBase = computed(() => Math.max(0, ...displayCanvasItems.value.map(item => item.zIndex ?? 0)) + 1)
const halfTokenOffsetPixels = computed(() => getHalfTokenOffsets(displayCanvasItems.value, gridSize.value))

// The single selected canvas token (only when exactly one is selected)
const singleSelectedToken = computed(() => {
    if (selectedIds.value.size !== 1) return null
    const [id] = selectedIds.value
    return canvasItems.value.find(item => item.id === id) ?? null
})

// The character object backing the single selected token
const singleSelectedCharacter = computed(() => {
    const token = singleSelectedToken.value
    if (!token?.characterId) return null
    return charactersStore.getById(token.characterId) ?? null
})

// Whether the current user may see the info area for the single selected token.
// GMs see all tokens; other users see only their own character, their familiar,
// and their summoned creature.
const canViewTokenInfo = computed(() => {
    if (!singleSelectedToken.value || !singleSelectedCharacter.value) return false
    if (campaignStore.isGMInActiveCampaign || authStore.isAdmin) return true

    const userId = authStore.user?.uid
    if (!userId) return false

    const charId = singleSelectedCharacter.value.id
    for (const myChar of charactersStore.filteredCharacters) {
        if (myChar.id === charId) return true
        if (myChar.witchFamiliar?.characterId === charId) return true
        if (myChar.summonerVessels?.some(v => v.isSummoned && v.beastId === charId)) return true
    }
    return false
})

// Whether the current user may edit stats in the info area
const canEditTokenInfo = computed(() => {
    const char = singleSelectedCharacter.value
    if (!char) return false
    if (campaignStore.isGMInActiveCampaign || authStore.isAdmin) return true
    const userId = authStore.user?.uid
    return !!userId && char.ownerId === userId
})

function toggleTokenVisibility() {
    const token = singleSelectedToken.value
    if (!token) return
    setTokenVisibility(token.id, !token.isHidden)
}

// ─── CharacterSheetPopup ────────────────────────────────────────────────────
const charSheetPopupOpen = ref(false)
const charSheetPopupCharacter = ref(null)

function openCharacterSheetPopup() {
    const char = singleSelectedCharacter.value
    if (!char) return
    charSheetPopupCharacter.value = char
    charSheetPopupOpen.value = true
}

/**
 * Cmd/Ctrl+left-click a token to immediately open its CharacterSheetPopup
 * in addition to the normal selection behaviour (handled by handleTokenMousedown).
 */
function handleTokenCmdClick(item, e) {
    if (e.button !== 0 || (!e.metaKey && !e.ctrlKey) || e.shiftKey) return
    if (!item.characterId) return
    if (!isGM.value && (item.isNpc || item.isBeast)) return
    const char = resolveCharacterById(item.characterId)
    if (!char) return
    selectedRadiusAreaId.value = null
    charSheetPopupCharacter.value = char
    charSheetPopupOpen.value = true
}

/** Double-clicking a token opens its CharacterSheetPopup directly. */
function handleTokenDoubleClick(item) {
    if (!item.characterId) return
    if (!isGM.value && (item.isNpc || item.isBeast)) return
    const char = resolveCharacterById(item.characterId)
    if (!char) return
    selectedRadiusAreaId.value = null
    charSheetPopupCharacter.value = char
    charSheetPopupOpen.value = true
}

// Close the popup automatically when a roll bubble appears for the character it shows.
// This covers all roll types (skill checks, damage, etc.) triggered from within the popup.
// If the user holds Shift when triggering the roll, the popup stays open.
watch(activeBubbles, (bubbles) => {
    if (!charSheetPopupOpen.value || !charSheetPopupCharacter.value) return
    if (isShiftHeld.value) return
    const charId = charSheetPopupCharacter.value.id
    const matchingItem = canvasItems.value.find(i => i.characterId === charId)
    if (matchingItem && bubbles[matchingItem.id]) {
        charSheetPopupOpen.value = false
    }
}, { deep: true })

// ─── Engagement spectate ────────────────────────────────────────────────────
const engagementSessionManager = useEngagementSession()
const spectatePopupOpen = ref(false)
const spectateCharacter = ref(null)
const spectateSessionId = ref(null)

/**
 * Whether a given canvas item's character is in an active engagement session.
 * Checks both the module-level in-memory set (for the current client) and the
 * character's persisted `engagementSessionId` field (for other clients).
 */
function isCharacterInEngagement(canvasItem) {
    if (!canvasItem?.characterId) return false
    if (engagedCharacterIds.value.has(canvasItem.characterId)) return true
    const char = charactersStore.getById(canvasItem.characterId)
    return !!char?.engagementSessionId
}

/**
 * The single selected character is in engagement and the current user is not
 * already an active participant (only then do we show the spectate button).
 */
const canSpectateSelectedToken = computed(() => {
    if (!singleSelectedToken.value) return false
    if (!isCharacterInEngagement(singleSelectedToken.value)) return false
    // Don't offer spectate if the user is already an active participant
    const sid = engagementSessionManager.sessionId?.value
    const spectating = engagementSessionManager.isSpectating?.value
    return !sid || spectating
})

function openSpectatePopup() {
    const char = singleSelectedCharacter.value
    if (!char?.engagementSessionId) return
    spectateCharacter.value = char
    spectateSessionId.value = char.engagementSessionId
    spectatePopupOpen.value = true
}

function closeSpectatePopup() {
    spectatePopupOpen.value = false
    spectateCharacter.value = null
    spectateSessionId.value = null
}

function onCharacterSaved(character) {
    broadcastCharacterUpdate(character)
}

async function handleToggleActiveTabletop() {
    if (!campaignId.value || !tabletopId.value) return
    const currentActiveId = campaignStore.activeCampaign?.activeTabletopId ?? null
    const newActiveId = tabletopId.value === currentActiveId ? null : tabletopId.value
    try {
        await campaignStore.setActiveTabletop(campaignId.value, newActiveId)
        // Broadcast the change to all connected campaign members so they redirect
        if (newActiveId) {
            announceActiveTabletopChanged(campaignId.value, newActiveId)
        }
    } catch (err) {
        console.error('Failed to toggle active tabletop:', err)
    }
}

function handleSwitchTabletop(targetTabletopId) {
    if (!campaignSlug.value || !targetTabletopId) return
    router.push(`/campaigns/${campaignSlug.value}/tabletop/${targetTabletopId}`)
}

// ─── Ensure activeCampaignId stays in sync on this page ─────────────────────
// isGMInActiveCampaign (and therefore isGMOnTabletop in PinnedTokensContainer)
// depends on userProfile.activeCampaignId matching the current campaign. On a
// hard refresh without a lobby visit, activeCampaignId may be null/stale, and
// a concurrent App.vue profile fetch can race against enterCampaign's REST call
// and overwrite the local fix. This watcher corrects it immediately whenever
// both campaignId and userProfile are available, without a REST roundtrip.
watch(
    [campaignId, () => userStore.userProfile],
    ([id, profile]) => {
        if (!id || !profile) return
        if (profile.activeCampaignId !== id) {
            userStore.userProfile = { ...profile, activeCampaignId: id }
        }
    },
    { immediate: true }
)

// Load state when campaign data becomes available.
// A watch (rather than onMounted) is required because child onMounted hooks run
// before the parent App.vue onMounted, which is where auth + campaigns are fetched.
// On a hard page refresh campaignId may therefore be null when the component first
// mounts; the watch fires again once it becomes non-null.
watch(campaignId, async (id) => {
    if (!id) return

    const fetches = []

    // Ensure this campaign is the active campaign so that GM-specific UI (e.g.
    // initiative badges in PinnedTokensContainer, which checks isGMInActiveCampaign)
    // resolves correctly on a hard refresh directly to the tabletop URL without
    // first navigating through the lobby page, which is where enterCampaign is
    // normally called.
    if (campaignStore.activeCampaign?.id !== id) {
        fetches.push(campaignStore.enterCampaign(id))
    }

    // Fetch tabletops for this campaign if the current tabletop is not yet in the store.
    const tid = tabletopId.value
    if (tid && !campaignStore.tabletops.some((t) => t.id === tid)) {
        fetches.push(campaignStore.fetchTabletops(id))
    }

    // Ensure campaign characters (NPCs & beast instances) are loaded so that
    // PinnedTokensContainer can resolve group members on a hard page refresh.
    // Always re-fetch rather than checking length: the array may hold characters
    // from a different campaign (e.g. after navigating between campaigns), leaving
    // beast-instance members in PinnedTokensContainer unresolvable.
    fetches.push(campaignStore.fetchCampaignCharacters(id))

    // Ensure player characters are loaded for the same reason.
    if (!charactersStore.characters.length) {
        fetches.push(charactersStore.fetch())
    }

    await Promise.all(fetches)
    loadState()

    // Populate the combat groups rail from the tabletop data for all users.
    const tabletop = campaignStore.tabletops.find((t) => t.id === tabletopId.value)
    characterContextStore.setGroupsFromTabletop(tabletop?.combatGroups ?? [])
    characterContextStore.setIsInitiativeActive(tabletop?.isInitiativeActive ?? false)
}, { immediate: true })

// Reload canvas state and combat groups when the user switches tabletops within the
// same campaign. The campaignId watcher above only fires on campaign change, so we
// need a separate watcher here to handle intra-campaign tabletop navigation.
watch(tabletopId, async (tid, oldTid) => {
    if (!tid || !campaignId.value || tid === oldTid) return

    if (!campaignStore.tabletops.some((t) => t.id === tid)) {
        await campaignStore.fetchTabletops(campaignId.value)
    }

    loadState()

    // Populate the combat groups rail from the tabletop data for all users.
    const tabletop = campaignStore.tabletops.find((t) => t.id === tid)
    characterContextStore.setGroupsFromTabletop(tabletop?.combatGroups ?? [])
    characterContextStore.setIsInitiativeActive(tabletop?.isInitiativeActive ?? false)
})

// On a hard page refresh, isGMInActiveCampaign may resolve after the campaignId
// watcher has already run (if the user profile loads late). Re-populate combat
// groups the moment GM status is confirmed so the initiative controls appear.
watch(isGM, (gm) => {
    if (!gm || !campaignId.value || !tabletopId.value) return
    if (characterContextStore.pinnedGroupIds.length > 0) return // already populated
    const tabletop = campaignStore.tabletops.find((t) => t.id === tabletopId.value)
    if (tabletop) {
        characterContextStore.setGroupsFromTabletop(tabletop?.combatGroups ?? [])
        characterContextStore.setIsInitiativeActive(tabletop?.isInitiativeActive ?? false)
    }
})

// Reactive fallback: populate combat groups as soon as the tabletop data lands in the
// store. This handles hard-refresh timing where the async campaignId watcher completes
// its network fetches before (or after) other reactive paths have set the groups.
// The getter returns null once groups are populated, stopping further firings.
watch(
    () => {
        if (characterContextStore.pinnedGroupIds.length > 0) return null
        const tid = tabletopId.value
        if (!tid) return null
        const tabletop = campaignStore.tabletops.find((t) => t.id === tid)
        // Only trigger when the server has actual groups to populate from.
        // Returning null for an empty server list prevents a loop where the timer
        // writes [] optimistically, the new array reference triggers this watcher,
        // setGroupsFromTabletop fires, and the pinnedGroups watcher sets another timer.
        if (!Array.isArray(tabletop?.combatGroups) || tabletop.combatGroups.length === 0) return null
        return tabletop.combatGroups
    },
    (combatGroups) => {
        if (!combatGroups) return
        const tabletop = campaignStore.tabletops.find((t) => t.id === tabletopId.value)
        if (!tabletop) return
        if (_combatGroupsDirty || _combatGroupsSaving) {
            if (!_combatGroupsSaving && (tabletop.revision ?? 0) > _combatGroupsRevision) {
                const current = reconstructCombatGroups(characterContextStore.pinnedGroups)
                if (JSON.stringify(current) !== JSON.stringify(tabletop.combatGroups) ||
                    characterContextStore.isInitiativeActive !== (tabletop.isInitiativeActive ?? false)) {
                    reloadForTabletopConflict()
                } else {
                    _combatGroupsRevision = tabletop.revision
                    _combatGroupsDirty = false
                }
            }
            return
        }
        characterContextStore.setGroupsFromTabletop(combatGroups)
        characterContextStore.setIsInitiativeActive(tabletop.isInitiativeActive ?? false)
    },
    { immediate: true }
)

// ─── Persist combat-group changes from the rail back to the tabletop ─────────
// When the GM renames, reorders, or sets initiative results for a group in
// PinnedTokensContainer, we reconstruct the combatGroups and save to the tabletop.
function reconstructCombatGroups(pinnedGroups) {
    return pinnedGroups.map((group) => ({
        id: group.id,
        name: group.name,
        combatants: (group.memberIds || []).map((charId) => {
            const campaignChar = campaignStore.campaignCharacters.find((c) => c.id === charId)
            let type = 'pc'
            if (campaignChar) {
                type = isBeastInstance(campaignChar) ? 'beast' : 'npc'
            }
            return { id: `${type}:${charId}`, type, characterId: charId }
        }),
        ...(group.initiativeResults != null ? { initiativeResults: group.initiativeResults } : {}),
    }))
}

async function persistCombatGroups() {
    if (_combatGroupsSaving || !_combatGroupsDirty) return
    const combatGroups = reconstructCombatGroups(characterContextStore.pinnedGroups)
    const tabletop = campaignStore.tabletops.find((entry) => entry.id === tabletopId.value)
    if (tabletop && JSON.stringify(combatGroups) === JSON.stringify(tabletop.combatGroups ?? []) &&
        characterContextStore.isInitiativeActive === (tabletop.isInitiativeActive ?? false)) {
        _combatGroupsDirty = false
        _combatGroupsRevision = tabletop.revision ?? 0
        return
    }
    _combatGroupsDirty = false
    _combatGroupsSaving = true
    const payload = { combatGroups, isInitiativeActive: characterContextStore.isInitiativeActive, revision: _combatGroupsRevision }
    try {
        const updated = await campaignStore.updateTabletop(campaignId.value, tabletopId.value, payload)
        _combatGroupsRevision = updated.revision
        groupsSaveError.value = ''
        broadcastStateUpdate(payload)
    } catch (error) {
        _combatGroupsDirty = true
        groupsSaveError.value = `Combat groups are not saved: ${error.message}`
        return
    } finally {
        _combatGroupsSaving = false
    }
    if (_combatGroupsDirty && !_combatGroupsSaveTimer) persistCombatGroups()
}

watch(
    [() => characterContextStore.pinnedGroups, () => characterContextStore.isInitiativeActive],
    () => {
        if (!isGM.value || !campaignId.value || !tabletopId.value) return
        // Skip save when the change originated from an incoming socket update to
        // prevent an echo loop: socket → setGroupsFromTabletop → watch → save → broadcast → socket…
        if (_applyingExternalCombatGroups) return
        if (!_combatGroupsDirty && !_combatGroupsSaving) {
            _combatGroupsRevision = campaignStore.tabletops.find((tabletop) => tabletop.id === tabletopId.value)?.revision ?? 0
        }
        _combatGroupsDirty = true
        if (_combatGroupsSaveTimer) clearTimeout(_combatGroupsSaveTimer)
        _combatGroupsSaveTimer = setTimeout(() => {
            _combatGroupsSaveTimer = null
            persistCombatGroups()
        }, 400)
    },
    { deep: true }
)

onUnmounted(() => {
    if (_combatGroupsSaveTimer) clearTimeout(_combatGroupsSaveTimer)
    characterContextStore.clearPinnedGroups()
})
</script>

<style scoped>
/* Root layout */
.tabletop-root {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    user-select: none;
    background: var(--overlay-black-medium);
    z-index: var(--z-overlay);
}

/* Canvas container */
.canvas-container {
    flex: 1;
    position: relative;
    overflow: hidden;
    /* Expose the toolbar height so the chatlog can position itself above the toolbar */
    --vtt-toolbar-height: 38px;
}

.canvas-container.is-panning,
.canvas-container.is-panning * {
    cursor: grabbing !important;
}

/* Grid overlay (outside the canvas div – tracks transform via backgroundPosition) */
.canvas-grid {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 3;
}

/* The infinite/bounded transform plane */
.canvas {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
    will-change: transform;
    z-index: 2;
}

.canvas-bg-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
}

.canvas-bg-tile {
    position: absolute;
    width: 100%;
    height: 100%;
}

.canvas-bg-tile-mask {
    width: 100%;
    height: 100%;
}

/* Background map image – fills the bounded canvas */
.canvas-bg-image {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    object-fit: fill;
    display: block;
    pointer-events: none;
    user-select: none;
    -webkit-user-drag: none;
}

/* Canvas tokens */
.canvas-item {
    position: absolute;
    left: 0;
    top: 0;
    cursor: pointer;
    /* overflow: visible so the name label can spill below the token square */
    overflow: visible;
}

.canvas-item.is-dragging {
    cursor: grabbing;
    opacity: 0.6;
}

/* GMs see hidden tokens at reduced opacity with a dashed outline */
.canvas-item.is-hidden-token {
    opacity: 0.6;
}

.canvas-item--ghost {
    pointer-events: none;
}

/* Rubber-band selection rectangle (canvas-space coords, inside .canvas div) */
.selection-rect {
    position: absolute;
    border: 1px solid var(--color-text-primary);
    background: rgba(255, 255, 255, 0.1);
    pointer-events: none;
    z-index: 9998;
}

/* Teleported toolbar portal – sits above PinnedTokensContainer (z-badge = 1200) */
.tabletop-toolbar-portal {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: calc(var(--z-badge) + 1);
}
</style>
