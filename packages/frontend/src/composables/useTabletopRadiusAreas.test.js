import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { useTabletopRadiusAreas } from './useTabletopRadiusAreas.js'

test('radius commits preserve token association and snap to the 5-foot grid', () => {
    let saves = 0
    const radius = useTabletopRadiusAreas({
        gridSize: ref(40),
        snapCenter: (value) => Math.floor(value / 40) * 40 + 20,
        isShiftHeld: ref(false),
        saveState: () => { saves += 1 },
    })

    radius.startMeasurement({ x: 100, y: 120 }, 'character-1')
    radius.radiusCurrent.value = { x: 122, y: 120 }
    radius.commit()

    assert.equal(radius.radiusAreas.value.length, 1)
    assert.equal(radius.radiusAreas.value[0].radiusFeet, 5)
    assert.equal(radius.radiusAreas.value[0].tokenId, 'character-1')
    assert.equal(radius.isRadiusMeasuring.value, false)
    assert.equal(saves, 1)
})
