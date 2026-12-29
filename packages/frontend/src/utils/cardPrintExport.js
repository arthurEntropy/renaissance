import { toBlob } from 'html-to-image'
import JSZip from 'jszip'
import {
  CARD_PRINT_OUTPUT_HEIGHT,
  CARD_PRINT_OUTPUT_WIDTH,
} from '@shared/types'

export function slugifyPrintName(value) {
  return String(value || 'card')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'card'
}

export function createPrintFolderName(model) {
  const shortId = String(model.id || 'card').replaceAll(/[^a-z0-9]/gi, '').slice(0, 8)
  return `${slugifyPrintName(model.name)}-${shortId || 'card'}`
}

export function createPrintFileName(index, count) {
  if (index === 0) return '01-front.png'
  if (count === 2 && index === 1) return '02-back.png'
  return `${String(index + 1).padStart(2, '0')}-side-${index + 1}.png`
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError')
}

async function waitForImage(image, signal) {
  throwIfAborted(signal)
  if (image.complete && image.naturalWidth) {
    if (image.decode) await image.decode()
    return
  }
  if (image.complete && !image.naturalWidth) {
    throw new Error(`Unable to load print image: ${image.currentSrc || image.src}`)
  }

  await new Promise((resolve, reject) => {
    const cleanup = () => {
      image.removeEventListener('load', loaded)
      image.removeEventListener('error', failed)
      signal?.removeEventListener('abort', aborted)
    }
    const loaded = async () => {
      try {
        if (image.decode) await image.decode()
        cleanup()
        if (!image.naturalWidth) throw new Error(`Unable to load print image: ${image.currentSrc || image.src}`)
        resolve()
      } catch (error) {
        cleanup()
        reject(error)
      }
    }
    const failed = () => {
      cleanup()
      reject(new Error(`Unable to load print image: ${image.currentSrc || image.src}`))
    }
    const aborted = () => {
      cleanup()
      reject(new DOMException('Export cancelled', 'AbortError'))
    }
    image.addEventListener('load', loaded, { once: true })
    image.addEventListener('error', failed, { once: true })
    signal?.addEventListener('abort', aborted, { once: true })
  })
}

function backgroundImageUrls(node) {
  const urls = new Set()
  for (const element of [node, ...node.querySelectorAll('*')]) {
    const value = getComputedStyle(element).backgroundImage
    for (const match of value.matchAll(/url\((['"]?)(.*?)\1\)/g)) {
      const url = match[2]
      if (url && !url.startsWith('data:') && !url.startsWith('blob:')) urls.add(url)
    }
  }
  return [...urls]
}

async function waitForPrintAssets(node, signal) {
  const imageNodes = [...node.querySelectorAll('img')]
  const backgroundImages = backgroundImageUrls(node).map((src) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = src
    return image
  })
  await Promise.all([...imageNodes, ...backgroundImages].map((image) =>
    waitForImage(image, signal)))
  throwIfAborted(signal)
}

export async function renderPrintNode(node, { signal } = {}) {
  throwIfAborted(signal)
  await document.fonts?.ready
  throwIfAborted(signal)
  const captureNode = node.cloneNode(true)
  Object.assign(captureNode.style, {
    transform: 'none',
    transformOrigin: 'top left',
    position: 'fixed',
    left: '0',
    top: '0',
    zIndex: '-1',
    pointerEvents: 'none',
  })
  document.body.appendChild(captureNode)
  try {
    await waitForPrintAssets(captureNode, signal)
    throwIfAborted(signal)
    const blob = await toBlob(captureNode, {
      width: CARD_PRINT_OUTPUT_WIDTH,
      height: CARD_PRINT_OUTPUT_HEIGHT,
      pixelRatio: 1,
      cacheBust: true,
      backgroundColor: '#000000',
    })
    throwIfAborted(signal)
    if (!blob) throw new Error('Unable to render card image')
    return blob
  } finally {
    captureNode.remove()
  }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function buildCardPrintZip({
  layouts,
  getCardNode,
  onProgress,
  signal,
}) {
  const zip = new JSZip()
  const manifest = []
  const totalFiles = layouts.reduce((sum, layout) =>
    sum + layout.sides.length + (layout.sides.length % 2), 0)
  let renderedFiles = 0

  for (const layout of layouts) {
    throwIfAborted(signal)
    const folderName = `${layout.itemType === 'equipment' ? 'equipment' : 'abilities'}/${createPrintFolderName(layout)}`
    for (let index = 0; index < layout.sides.length; index += 1) {
      const node = await getCardNode({ layout, index, kind: layout.sides[index].kind })
      throwIfAborted(signal)
      if (!node) throw new Error(`Preview for "${layout.name}" is not available`)
      const blob = await renderPrintNode(node, { signal })
      zip.file(`${folderName}/${createPrintFileName(
        index,
        layout.sides.length + (layout.sides.length % 2),
      )}`, blob)
      renderedFiles += 1
      onProgress?.({ current: renderedFiles, total: totalFiles, cardName: layout.name })
    }

    if (layout.sides.length % 2 === 1) {
      const backIndex = layout.sides.length
      const node = await getCardNode({ layout, index: backIndex, kind: 'back' })
      throwIfAborted(signal)
      if (!node) throw new Error(`Back preview for "${layout.name}" is not available`)
      const blob = await renderPrintNode(node, { signal })
      zip.file(`${folderName}/${createPrintFileName(
        backIndex,
        layout.sides.length + 1,
      )}`, blob)
      renderedFiles += 1
      onProgress?.({ current: renderedFiles, total: totalFiles, cardName: layout.name })
    }

    manifest.push({
      id: layout.id,
      name: layout.name,
      itemType: layout.itemType,
      sideCount: layout.sides.length + (layout.sides.length % 2),
      contentSideCount: layout.sides.length,
      usedItemBackgroundBack: layout.sides.length % 2 === 1,
      descriptionFontSize: layout.fontSize,
      warnings: layout.warnings,
      folder: folderName,
    })
  }

  zip.file('manifest.json', JSON.stringify({
    generatedAt: new Date().toISOString(),
    dimensions: {
      width: CARD_PRINT_OUTPUT_WIDTH,
      height: CARD_PRINT_OUTPUT_HEIGHT,
      dpi: 300,
    },
    cards: manifest,
  }, null, 2))

  throwIfAborted(signal)
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'STORE',
  }, (metadata) => onProgress?.({
    current: totalFiles,
    total: totalFiles,
    cardName: 'Creating ZIP',
    percent: Math.round(metadata.percent),
  }))
  throwIfAborted(signal)
  return blob
}
