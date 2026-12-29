import { isIP } from 'node:net'

const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const DEFAULT_ALLOWED_HOSTS = [
  'images.renaissancegame.com',
  'renaissance-frontend.onrender.com',
  'www.renaissancegame.com',
]

const allowedHosts = new Set(DEFAULT_ALLOWED_HOSTS)
try {
  allowedHosts.add(new URL(process.env.IMAGE_PUBLIC_BASE_URL).hostname)
} catch {
  // Optional environment configuration.
}

export const CARD_PRINT_IMAGE_TIMEOUT_MS = 30000

export function isAllowedCardPrintImageUrl(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    return false
  }
  return url.protocol === 'https:' &&
    allowedHosts.has(url.hostname) &&
    !url.username &&
    !url.password &&
    (!url.port || url.port === '443') &&
    !isIP(url.hostname)
}

export async function readLimitedImageBody(responseBody, maxBytes = MAX_IMAGE_BYTES) {
  if (!responseBody?.getReader) throw new TypeError('Image response does not have a readable body')
  const reader = responseBody.getReader()
  const chunks = []
  let byteLength = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    byteLength += value.byteLength
    if (byteLength > maxBytes) {
      await reader.cancel()
      const error = new Error('Print image is too large')
      error.code = 'CARD_PRINT_IMAGE_TOO_LARGE'
      throw error
    }
    chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks, byteLength)
}

export async function proxyCardPrintImage(req, res) {
  const sourceUrl = typeof req.query.url === 'string' ? req.query.url : ''
  if (!isAllowedCardPrintImageUrl(sourceUrl)) {
    return res.status(400).json({ error: 'Unsupported print image URL' })
  }

  try {
    let currentUrl = sourceUrl
    let upstream
    for (let redirects = 0; redirects < 4; redirects += 1) {
      upstream = await fetch(currentUrl, {
        redirect: 'manual',
        signal: AbortSignal.timeout(CARD_PRINT_IMAGE_TIMEOUT_MS),
        headers: { 'User-Agent': 'RenaissanceCardPrint/1.0' },
      })
      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location')
        const next = location ? new URL(location, currentUrl).toString() : null
        if (!next || !isAllowedCardPrintImageUrl(next)) {
          return res.status(400).json({ error: 'Print image redirect is not allowed' })
        }
        currentUrl = next
        continue
      }
      break
    }

    if (!upstream?.ok) {
      return res.status(502).json({ error: `Unable to load print image (${upstream?.status || 'network error'})` })
    }

    const contentType = upstream.headers.get('content-type') || ''
    if (!contentType.startsWith('image/')) {
      return res.status(415).json({ error: 'Print image URL did not return an image' })
    }
    const contentLength = Number(upstream.headers.get('content-length'))
    if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
      return res.status(413).json({ error: 'Print image is too large' })
    }

    const buffer = await readLimitedImageBody(upstream.body)

    res.set({
      'Cache-Control': 'public, max-age=86400',
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
    })
    res.send(buffer)
  } catch (error) {
    if (error.code === 'CARD_PRINT_IMAGE_TOO_LARGE') {
      return res.status(413).json({ error: 'Print image is too large' })
    }
    console.error('Error proxying card print image:', error)
    res.status(502).json({ error: 'Unable to load print image' })
  }
}
