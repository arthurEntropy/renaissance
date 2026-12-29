const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/+$/, '')

export function getCardPrintImageUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) return url || ''
  const proxyUrl = new URL(`${API_BASE_URL}/card-print-image`)
  proxyUrl.searchParams.set('url', url)
  return proxyUrl.toString()
}
