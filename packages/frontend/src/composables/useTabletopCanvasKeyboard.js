export function useTabletopCanvasKeyboard({
    undo,
    redo,
    canvasItems,
    selectedIds,
    recordSnapshot,
    saveState,
    isCmdHeld,
    isShiftHeld,
    isAltHeld,
    isMeasuring,
    dragState,
    measureTracks,
    measureWaypoints,
    measureCurrent,
    isRadiusMeasuring,
    radiusOrigin,
    radiusCurrent,
    selectedRadiusAreaId,
    editingRadiusAreaId,
    removeRadiusArea,
    clearRadiusSourceToken,
    clearRadiusResize,
}) {
    function handleGlobalKeydown(event) {
        const tag = document.activeElement?.tagName?.toLowerCase()
        if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) return

        if (event.key === 'Meta' || event.key === 'Control') isCmdHeld.value = true
        if (event.key === 'Shift') isShiftHeld.value = true
        if (event.key === 'Alt') isAltHeld.value = true

        const ctrlOrCmd = event.metaKey || event.ctrlKey
        if (ctrlOrCmd && event.key === 'z') {
            event.preventDefault()
            if (event.shiftKey) redo()
            else undo()
            return
        }

        if (ctrlOrCmd && event.key === 'y') {
            event.preventDefault()
            redo()
            return
        }

        if ((event.key === 'Delete' || event.key === 'Backspace') && selectedIds.value.size > 0) {
            event.preventDefault()
            recordSnapshot()
            const toDelete = new Set(selectedIds.value)
            canvasItems.value = canvasItems.value.filter((item) => !toDelete.has(item.id))
            selectedIds.value = new Set()
            saveState()
            return
        }

        if (event.key === 'Shift' && isMeasuring.value) {
            event.preventDefault()
            if (dragState.value) {
                measureTracks.value = measureTracks.value.map((track) => {
                    if (!track.currentPoint) return track
                    return {
                        ...track,
                        waypoints: [...track.waypoints, { ...track.currentPoint }],
                    }
                })
            } else if (measureCurrent.value) {
                measureWaypoints.value = [...measureWaypoints.value, { ...measureCurrent.value }]
            }
            return
        }

        if (event.key === 'Escape') {
            if (isMeasuring.value && !dragState.value) {
                event.preventDefault()
                isMeasuring.value = false
                measureWaypoints.value = []
                measureCurrent.value = null
            }
            if (isRadiusMeasuring.value) {
                event.preventDefault()
                isRadiusMeasuring.value = false
                radiusOrigin.value = null
                radiusCurrent.value = null
                clearRadiusSourceToken()
                editingRadiusAreaId.value = null
                clearRadiusResize()
            }
            if (selectedRadiusAreaId.value) {
                event.preventDefault()
                selectedRadiusAreaId.value = null
            }
        }

        if ((event.key === 'Delete' || event.key === 'Backspace') &&
            selectedRadiusAreaId.value && selectedIds.value.size === 0) {
            event.preventDefault()
            removeRadiusArea(selectedRadiusAreaId.value)
        }
    }

    function handleGlobalKeyup(event) {
        if (event.key === 'Meta' || event.key === 'Control') isCmdHeld.value = false
        if (event.key === 'Shift') isShiftHeld.value = false
        if (event.key === 'Alt') isAltHeld.value = false
    }

    function clearModifierKeys() {
        isShiftHeld.value = false
        isCmdHeld.value = false
        isAltHeld.value = false
    }

    function handleVisibilityChange() {
        if (document.visibilityState === 'visible') clearModifierKeys()
    }

    return {
        handleGlobalKeydown,
        handleGlobalKeyup,
        handleWindowBlur: clearModifierKeys,
        handleVisibilityChange,
    }
}
