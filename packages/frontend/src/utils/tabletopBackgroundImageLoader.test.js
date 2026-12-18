import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTabletopBackgroundImageLoader } from './tabletopBackgroundImageLoader.js'

test('only the latest request for the active tabletop can set its background', () => {
    const images = []
    const savedImages = []
    let campaignId = 'campaign-a'
    let tabletopId = 'tabletop-a'
    let currentImage = null
    let saveCount = 0
    let resetCount = 0
    const loader = createTabletopBackgroundImageLoader({
        createImage: () => {
            const image = { naturalWidth: 100, naturalHeight: 50 }
            images.push(image)
            return image
        },
        getCampaignId: () => campaignId,
        getTabletopId: () => tabletopId,
        getCurrentImage: () => currentImage,
        setImage: (image) => {
            currentImage = image
            savedImages.push(image)
        },
        saveState: () => { saveCount += 1 },
        resetView: () => { resetCount += 1 },
    })

    loader.load('older-map.png')
    loader.load('newer-map.png')
    images[0].onload()
    assert.equal(currentImage, null)
    assert.equal(saveCount, 0)

    tabletopId = 'tabletop-b'
    images[1].onload()
    assert.equal(currentImage, null)
    assert.equal(saveCount, 0)

    loader.load('active-map.png')
    images[2].onload()
    assert.equal(currentImage.url, 'active-map.png')
    assert.equal(savedImages.length, 1)
    assert.equal(saveCount, 1)
    assert.equal(resetCount, 1)
})

test('clearing a background invalidates an in-flight image request', () => {
    let image
    let currentImage = { url: 'old-map.png' }
    let saveCount = 0
    const loader = createTabletopBackgroundImageLoader({
        createImage: () => (image = { naturalWidth: 20, naturalHeight: 10 }),
        getCampaignId: () => 'campaign',
        getTabletopId: () => 'tabletop',
        getCurrentImage: () => currentImage,
        setImage: (value) => { currentImage = value },
        saveState: () => { saveCount += 1 },
        resetView: () => {},
    })

    loader.load('pending-map.png')
    loader.clear()
    image.onload()

    assert.equal(currentImage, null)
    assert.equal(saveCount, 1)
})
