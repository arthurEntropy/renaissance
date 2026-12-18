import { watch } from 'vue'

export function useTabletopPageLifecycle({
    campaignId,
    tabletopId,
    isGM,
    campaignStore,
    charactersStore,
    userStore,
    characterContextStore,
    loadState,
    loadGroups,
}) {
    watch(
        [campaignId, () => userStore.userProfile],
        ([id, profile]) => {
            if (!id || !profile || profile.activeCampaignId === id) return
            userStore.userProfile = { ...profile, activeCampaignId: id }
        },
        { immediate: true }
    )

    watch(campaignId, async (id) => {
        if (!id) return

        const fetches = []
        if (campaignStore.activeCampaign?.id !== id) fetches.push(campaignStore.enterCampaign(id))

        const tid = tabletopId.value
        if (tid && !campaignStore.tabletops.some((tabletop) => tabletop.id === tid)) {
            fetches.push(campaignStore.fetchTabletops(id))
        }

        fetches.push(campaignStore.fetchCampaignCharacters(id))
        if (!charactersStore.characters.length) fetches.push(charactersStore.fetch())

        await Promise.all(fetches)
        if (campaignId.value !== id) return

        loadState()
        const tabletop = campaignStore.tabletops.find((entry) => entry.id === tabletopId.value)
        loadGroups(tabletop)
    }, { immediate: true })

    watch(tabletopId, async (tid, oldTid) => {
        const cid = campaignId.value
        if (!tid || !cid || tid === oldTid) return

        if (!campaignStore.tabletops.some((tabletop) => tabletop.id === tid)) {
            await campaignStore.fetchTabletops(cid)
        }
        if (campaignId.value !== cid || tabletopId.value !== tid) return

        loadState()
        const tabletop = campaignStore.tabletops.find((entry) => entry.id === tid)
        loadGroups(tabletop)
    })

    watch(isGM, (gm) => {
        if (!gm || !campaignId.value || !tabletopId.value) return
        if (characterContextStore.pinnedGroupIds.length > 0) return
        const tabletop = campaignStore.tabletops.find((entry) => entry.id === tabletopId.value)
        if (tabletop) loadGroups(tabletop)
    })
}
