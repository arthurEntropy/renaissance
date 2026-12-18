import { ref, unref, watch, onUnmounted } from 'vue'
import { reloadForTabletopConflict } from '../utils/tabletopConflict.js'
import { tabletopSnapshotAction } from '../utils/tabletopSnapshotPolicy.js'

export function useTabletopCanvasPersistence({
    campaignId,
    tabletopId,
    campaignStore,
    readState,
    applyLoadedState,
    applyExternalState: applyExternalSnapshot,
    resetState,
    onStateSaved,
}) {
    let _saveTimer = null
    let _debouncedSave = null
    let _stateReady = false
    let _applyingExternalState = false
    let _savingPromise = null
    const _savingTabletopIds = new Set()
    const _pendingSaves = new Map()
    const _revisions = new Map()
    const saveError = ref('')

    const saveKey = ({ cid, tid }) => `${cid}:${tid}`
    const getRevision = (tid) => {
        if (_revisions.has(tid)) return _revisions.get(tid)
        return campaignStore.tabletops.find((tabletop) => tabletop.id === tid)?.revision ?? 0
    }

    function enqueueSave(pending) {
        _pendingSaves.set(saveKey(pending), pending)
        return persistPendingState()
    }

    async function persistPendingState() {
        if (_savingPromise) return _savingPromise

        _savingPromise = (async () => {
            while (_pendingSaves.size) {
                const [key, pending] = _pendingSaves.entries().next().value
                _pendingSaves.delete(key)
                _savingTabletopIds.add(pending.tid)
                try {
                    const updated = await campaignStore.updateTabletop(pending.cid, pending.tid, {
                        ...pending.snapshot,
                        transform: pending.transform,
                        revision: getRevision(pending.tid),
                    })
                    _revisions.set(pending.tid, updated.revision)
                    if (unref(tabletopId) === pending.tid) {
                        saveError.value = ''
                        onStateSaved?.({ ...pending.snapshot, revision: updated.revision })
                    }
                    if (!_pendingSaves.size) saveError.value = ''
                } catch (error) {
                    if (!_pendingSaves.has(key)) _pendingSaves.set(key, pending)
                    saveError.value = `Tabletop changes are not saved: ${error.message}`
                    return
                } finally {
                    _savingTabletopIds.delete(pending.tid)
                }
            }
        })()

        try {
            await _savingPromise
        } finally {
            _savingPromise = null
        }

        if (_pendingSaves.size && !saveError.value) return persistPendingState()
    }

    function flushPendingState() {
        if (_saveTimer) {
            clearTimeout(_saveTimer)
            _saveTimer = null
            if (_debouncedSave) {
                _pendingSaves.set(saveKey(_debouncedSave), _debouncedSave)
                _debouncedSave = null
            }
        }
        return persistPendingState()
    }

    function saveState() {
        if (!_stateReady) {
            console.warn('[VTT] saveState blocked: state not yet loaded for this tabletop')
            return
        }
        if (_applyingExternalState) return

        const cid = unref(campaignId)
        const tid = unref(tabletopId)
        if (!cid || !tid) return

        if (_saveTimer) clearTimeout(_saveTimer)
        const snapshot = readState()
        const transform = snapshot.transform
        delete snapshot.transform
        _debouncedSave = {
            cid,
            tid,
            snapshot,
            transform,
        }

        _saveTimer = setTimeout(() => {
            _saveTimer = null
            const pending = _debouncedSave
            _debouncedSave = null
            if (pending) enqueueSave(pending)
        }, 500)
    }

    function loadState() {
        _stateReady = false
        const tid = unref(tabletopId)
        const tabletop = campaignStore.tabletops.find((entry) => entry.id === tid)
        if (!tabletop) {
            console.warn(`[VTT] loadState: tabletop "${tid}" not found in store (${campaignStore.tabletops.length} tabletop(s) available). State will not be saved until it is loaded.`)
            return
        }
        _revisions.set(tid, tabletop.revision ?? 0)
        if (!_pendingSaves.size) saveError.value = ''
        applyLoadedState(tabletop)
        _stateReady = true
    }

    function applyExternalState(snapshot) {
        if (!snapshot) return false
        const tid = unref(tabletopId)
        const cid = unref(campaignId)
        const key = `${cid}:${tid}`
        const hasPendingState = _debouncedSave?.tid === tid ||
            _pendingSaves.has(key) ||
            _savingTabletopIds.has(tid)
        const action = tabletopSnapshotAction(
            snapshot.revision,
            getRevision(tid),
            hasPendingState
        )
        if (action === 'conflict') reloadForTabletopConflict()
        if (action === 'roll-log-only') {
            applyExternalSnapshot(snapshot, { rollLogOnly: true })
            return false
        }
        if (action !== 'apply') return false

        _revisions.set(tid, snapshot.revision)
        campaignStore.applyTabletopSnapshot(tid, snapshot)
        _applyingExternalState = true
        try {
            applyExternalSnapshot(snapshot)
        } finally {
            _applyingExternalState = false
        }
        return true
    }

    watch(
        () => {
            const tid = unref(tabletopId)
            return campaignStore.tabletops.find((tabletop) => tabletop.id === tid)?.revision
        },
        (revision) => {
            const tid = unref(tabletopId)
            if (!Number.isSafeInteger(revision) || revision <= getRevision(tid)) return
            _revisions.set(tid, revision)
        },
        { flush: 'sync' }
    )

    watch(
        () => unref(tabletopId),
        (newId, oldId) => {
            if (!newId || newId === oldId) return
            _stateReady = false
            flushPendingState()
            resetState()
            loadState()
        }
    )

    onUnmounted(() => {
        _stateReady = false
        flushPendingState()
    })

    return {
        saveError,
        saveState,
        loadState,
        applyExternalState,
        retrySave: flushPendingState,
    }
}
