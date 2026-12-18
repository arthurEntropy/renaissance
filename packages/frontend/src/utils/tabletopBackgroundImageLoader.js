import { clampReflectionExtent } from './tabletopReflection.js'

export function createTabletopBackgroundImageLoader({
    createImage = () => new Image(),
    getCampaignId,
    getTabletopId,
    getCurrentImage,
    setImage,
    saveState,
    resetView,
    onError,
}) {
    let requestId = 0

    function invalidate() {
        requestId += 1
    }

    function clear() {
        invalidate()
        setImage(null)
        saveState()
    }

    function load(url) {
        if (!url) {
            clear()
            return
        }

        const thisRequestId = ++requestId
        const campaignId = getCampaignId()
        const tabletopId = getTabletopId()
        const image = createImage()
        image.onload = () => {
            if (thisRequestId !== requestId ||
                campaignId !== getCampaignId() ||
                tabletopId !== getTabletopId()) return

            const currentImage = getCurrentImage()
            setImage({
                url,
                naturalWidth: image.naturalWidth,
                naturalHeight: image.naturalHeight,
                reflectionEnabled: currentImage?.reflectionEnabled ?? false,
                reflectionExtent: clampReflectionExtent(currentImage?.reflectionExtent),
            })
            saveState()
            resetView()
        }
        image.onerror = () => {
            if (thisRequestId === requestId &&
                campaignId === getCampaignId() &&
                tabletopId === getTabletopId()) onError?.(url)
        }
        image.src = url
    }

    return { load, clear, invalidate }
}
