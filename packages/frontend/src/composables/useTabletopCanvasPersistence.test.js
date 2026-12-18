import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRenderer, defineComponent, h, nextTick, ref } from 'vue'
import { useTabletopCanvasPersistence } from './useTabletopCanvasPersistence.js'

function createTestRenderer() {
    return createRenderer({
        createElement: (type) => ({ type, children: [], parent: null }),
        createText: (text) => ({ text, parent: null }),
        createComment: (text) => ({ comment: text, parent: null }),
        setText: (node, text) => { node.text = text },
        setElementText: (node, text) => { node.text = text },
        parentNode: (node) => node.parent,
        nextSibling: (node) => {
            const siblings = node.parent?.children ?? []
            return siblings[siblings.indexOf(node) + 1] ?? null
        },
        insert: (node, parent, anchor = null) => {
            node.parent = parent
            const index = anchor ? parent.children.indexOf(anchor) : -1
            if (index < 0) parent.children.push(node)
            else parent.children.splice(index, 0, node)
        },
        remove: (node) => {
            const siblings = node.parent?.children ?? []
            const index = siblings.indexOf(node)
            if (index >= 0) siblings.splice(index, 1)
        },
        patchProp: () => {},
    })
}

function createPersistenceHarness() {
    const campaignId = ref('campaign')
    const tabletopId = ref('tabletop-a')
    const canvasState = ref('initial')
    const updates = []
    const campaignStore = {
        tabletops: [
            { id: 'tabletop-a', revision: 3, items: [] },
            { id: 'tabletop-b', revision: 7, items: [] },
        ],
        updateTabletop: async (cid, tid, payload) => {
            updates.push({ cid, tid, payload })
            return { id: tid, revision: payload.revision + 1 }
        },
        applyTabletopSnapshot: () => {},
    }

    let persistence
    const component = defineComponent({
        setup() {
            persistence = useTabletopCanvasPersistence({
                campaignId,
                tabletopId,
                campaignStore,
                readState: () => ({
                    items: [canvasState.value],
                    transform: { x: 1, y: 2, scale: 1 },
                }),
                applyLoadedState: (tabletop) => { canvasState.value = tabletop.id },
                applyExternalState: () => {},
                resetState: () => { canvasState.value = 'reset' },
                onStateSaved: () => {},
            })
            persistence.loadState()
            return () => h('div')
        },
    })

    const app = createTestRenderer().createApp(component)
    app.mount({ children: [] })
    return { app, persistence, campaignId, tabletopId, canvasState, updates }
}

test('route changes flush the debounced canvas snapshot to its original tabletop', async () => {
    const harness = createPersistenceHarness()
    harness.canvasState.value = 'last edit'
    harness.persistence.saveState()
    harness.tabletopId.value = 'tabletop-b'

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))

    assert.equal(harness.updates.length, 1)
    assert.equal(harness.updates[0].tid, 'tabletop-a')
    assert.deepEqual(harness.updates[0].payload.items, ['last edit'])
    assert.equal(harness.updates[0].payload.revision, 3)
    assert.equal(harness.canvasState.value, 'tabletop-b')

    harness.app.unmount()
})

test('unmount flushes a pending canvas snapshot instead of dropping it', async () => {
    const harness = createPersistenceHarness()
    harness.canvasState.value = 'final edit'
    harness.persistence.saveState()
    harness.app.unmount()

    await new Promise((resolve) => setTimeout(resolve, 0))

    assert.equal(harness.updates.length, 1)
    assert.equal(harness.updates[0].tid, 'tabletop-a')
    assert.deepEqual(harness.updates[0].payload.items, ['final edit'])
})
