import { test } from 'node:test'
import assert from 'node:assert/strict'
import { useBaseEntityStore } from './useBaseEntityStore.js'
import { useSingleEntityStore } from './useSingleEntityStore.js'

test('reset prevents an earlier account fetch from repopulating stores', async () => {
  let resolveList
  let resolveProfile
  const list = useBaseEntityStore({ getAll: () => new Promise(resolve => { resolveList = resolve }) }, 'items')
  const profile = useSingleEntityStore({
    getCurrentProfile: () => new Promise(resolve => { resolveProfile = resolve }),
  }, 'profile')
  const listFetch = list.fetch()
  const profileFetch = profile.fetch()
  list.reset()
  profile.reset()
  resolveList([{ id: 'old-account' }])
  resolveProfile({ id: 'old-account' })
  await Promise.all([listFetch, profileFetch])
  assert.deepEqual(list.allItems.value, [])
  assert.equal(profile.entity.value, null)
})

test('reset prevents an earlier profile update from repopulating the new account', async () => {
  let resolveUpdate
  const profile = useSingleEntityStore({
    updateCurrentProfile: () => new Promise(resolve => { resolveUpdate = resolve }),
  }, 'profile')
  const update = profile.update({ name: 'Old' })
  profile.reset()
  resolveUpdate({ id: 'old-account' })
  await assert.rejects(update, /Account changed/)
  assert.equal(profile.entity.value, null)
})
