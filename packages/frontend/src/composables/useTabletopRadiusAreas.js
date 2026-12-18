import { ref } from 'vue'

const RADIUS_RANGE_FEET = [5, 25, 50, 100, 200]

export function useTabletopRadiusAreas({ gridSize, snapCenter, isShiftHeld, saveState }) {
    const isRadiusMeasuring = ref(false)
    const radiusOrigin = ref(null)
    const radiusCurrent = ref(null)
    const radiusAreas = ref([])
    const selectedRadiusAreaId = ref(null)
    const editingRadiusAreaId = ref(null)
    const hoveringRadiusAreaId = ref(null)
    const hoveredCanvasPos = ref(null)
    const isResizeDrag = ref(false)
    const areaMoveState = ref(null)
    const radiusSourceTokenId = ref(null)

    function startMeasurement(origin, sourceTokenId = null) {
        isRadiusMeasuring.value = true
        radiusOrigin.value = { ...origin }
        radiusCurrent.value = { ...origin }
        radiusSourceTokenId.value = sourceTokenId
    }

    function clearMeasurement() {
        isRadiusMeasuring.value = false
        radiusOrigin.value = null
        radiusCurrent.value = null
        radiusSourceTokenId.value = null
    }

    function updateHover(pos) {
        hoveredCanvasPos.value = pos
        if (!pos) {
            hoveringRadiusAreaId.value = null
            return
        }

        hoveringRadiusAreaId.value = null
        for (let i = radiusAreas.value.length - 1; i >= 0; i--) {
            const area = radiusAreas.value[i]
            const radius = area.radiusFeet * gridSize.value / 5
            const dx = pos.canvasX - area.originX
            const dy = pos.canvasY - area.originY
            if (dx * dx + dy * dy <= radius * radius) {
                hoveringRadiusAreaId.value = area.id
                break
            }
        }
    }

    function computeRadiusFeet(originX, originY, currentX, currentY, shiftHeld) {
        const dx = currentX - originX
        const dy = currentY - originY
        const rawFeet = Math.sqrt(dx * dx + dy * dy) * 5 / gridSize.value
        if (shiftHeld) {
            return RADIUS_RANGE_FEET.reduce((best, feet) =>
                Math.abs(feet - rawFeet) < Math.abs(best - rawFeet) ? feet : best,
                RADIUS_RANGE_FEET[0]
            )
        }
        return Math.max(5, Math.round(rawFeet / 5) * 5)
    }

    function commit() {
        if (!radiusOrigin.value || !radiusCurrent.value) return
        const feet = computeRadiusFeet(
            radiusOrigin.value.x,
            radiusOrigin.value.y,
            radiusCurrent.value.x,
            radiusCurrent.value.y,
            isShiftHeld.value
        )
        if (feet < 1) return

        if (editingRadiusAreaId.value) {
            const index = radiusAreas.value.findIndex((area) => area.id === editingRadiusAreaId.value)
            if (index !== -1) {
                const area = radiusAreas.value[index]
                area.originX = radiusOrigin.value.x
                area.originY = radiusOrigin.value.y
                area.radiusFeet = feet
                radiusAreas.value.splice(index, 1)
                radiusAreas.value.push(area)
            }
            editingRadiusAreaId.value = null
        } else {
            radiusAreas.value.push({
                id: crypto.randomUUID(),
                originX: radiusOrigin.value.x,
                originY: radiusOrigin.value.y,
                radiusFeet: feet,
                color: '#ffffff',
                label: '',
                tokenId: radiusSourceTokenId.value ?? null,
            })
        }
        clearMeasurement()
        saveState()
    }

    function removeRadiusArea(id) {
        radiusAreas.value = radiusAreas.value.filter((area) => area.id !== id)
        if (selectedRadiusAreaId.value === id) selectedRadiusAreaId.value = null
        saveState()
    }

    function setRadiusAreaColor(id, color) {
        const area = radiusAreas.value.find((entry) => entry.id === id)
        if (area) {
            area.color = color
            saveState()
        }
    }

    function setRadiusAreaLabel(id, label) {
        const area = radiusAreas.value.find((entry) => entry.id === id)
        if (area) {
            area.label = label
            saveState()
        }
    }

    function bringRadiusAreaToFront(areaId) {
        const index = radiusAreas.value.findIndex((area) => area.id === areaId)
        if (index !== -1 && index !== radiusAreas.value.length - 1) {
            const [area] = radiusAreas.value.splice(index, 1)
            radiusAreas.value.push(area)
        }
    }

    function beginEditRadiusArea(id) {
        const area = radiusAreas.value.find((entry) => entry.id === id)
        if (!area) return
        editingRadiusAreaId.value = id
        startMeasurement({ x: area.originX, y: area.originY }, area.tokenId ?? null)
        const radiusPx = area.radiusFeet * gridSize.value / 5
        radiusCurrent.value = { x: area.originX + radiusPx, y: area.originY }
    }

    function beginRadiusResize(areaId) {
        bringRadiusAreaToFront(areaId)
        beginEditRadiusArea(areaId)
        isResizeDrag.value = true
    }

    function beginAreaMove(areaId, clientX, clientY) {
        const area = radiusAreas.value.find((entry) => entry.id === areaId)
        if (!area) return
        areaMoveState.value = {
            areaId,
            originX: area.originX,
            originY: area.originY,
            startMouseX: clientX,
            startMouseY: clientY,
        }
        bringRadiusAreaToFront(areaId)
    }

    function moveArea(clientX, clientY, scale) {
        const state = areaMoveState.value
        if (!state) return false
        const area = radiusAreas.value.find((entry) => entry.id === state.areaId)
        if (area) {
            area.originX = snapCenter(state.originX + (clientX - state.startMouseX) / scale)
            area.originY = snapCenter(state.originY + (clientY - state.startMouseY) / scale)
        }
        return true
    }

    function finishAreaMove() {
        const state = areaMoveState.value
        if (!state) return false
        const area = radiusAreas.value.find((entry) => entry.id === state.areaId)
        if (area) {
            area.originX = snapCenter(area.originX)
            area.originY = snapCenter(area.originY)
        }
        areaMoveState.value = null
        saveState()
        return true
    }

    function finishResize() {
        if (!isResizeDrag.value) return false
        isResizeDrag.value = false
        if (isRadiusMeasuring.value && radiusOrigin.value && radiusCurrent.value) {
            commit()
        } else {
            clearMeasurement()
            editingRadiusAreaId.value = null
        }
        return true
    }

    function reset() {
        clearMeasurement()
        radiusAreas.value = []
        selectedRadiusAreaId.value = null
        editingRadiusAreaId.value = null
        hoveringRadiusAreaId.value = null
        hoveredCanvasPos.value = null
        isResizeDrag.value = false
        areaMoveState.value = null
    }

    return {
        isRadiusMeasuring,
        radiusOrigin,
        radiusCurrent,
        radiusAreas,
        selectedRadiusAreaId,
        editingRadiusAreaId,
        hoveringRadiusAreaId,
        hoveredCanvasPos,
        isResizeDrag,
        areaMoveState,
        startMeasurement,
        clearMeasurement,
        setSourceTokenId: (id) => { radiusSourceTokenId.value = id },
        updateHover,
        commit,
        removeRadiusArea,
        setRadiusAreaColor,
        setRadiusAreaLabel,
        beginEditRadiusArea,
        beginRadiusResize,
        beginAreaMove,
        bringRadiusAreaToFront,
        moveArea,
        finishAreaMove,
        finishResize,
        reset,
    }
}
