const SIZES = new Set([32, 128, 384, 640, 1024, 2048])
const IMAGE_PATH = /^\/midjourney\/v1\/[0-9a-f-]{36}\/\d+\/[0-9a-f]{64}\/original\.(?:png|jpe?g|webp)$/i

export function getOwnedImageVariant(url, resolution, baseUrl) {
  if (typeof url !== 'string' || typeof baseUrl !== 'string' || !SIZES.has(resolution)) return null

  let image
  let base
  try {
    image = new URL(url)
    base = new URL(baseUrl)
  } catch {
    return null
  }
  if (base.protocol !== 'https:' || image.origin !== base.origin || !IMAGE_PATH.test(image.pathname)) return null
  image.pathname = image.pathname.replace(/original\.(?:png|jpe?g|webp)$/i, `w${resolution}.webp`)
  image.search = ''
  image.hash = ''
  return image.href
}
