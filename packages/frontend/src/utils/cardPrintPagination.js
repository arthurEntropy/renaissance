import {
  normalizeCardPrintFontSize,
  CARD_PRINT_OUTPUT_HEIGHT,
  CARD_PRINT_OUTPUT_WIDTH,
} from '@shared/types'

const textMeasureCanvas = document.createElement('canvas')
const textMeasureContext = textMeasureCanvas.getContext('2d')

function measureNameLines(name, fontSize, availableWidth) {
  if (!textMeasureContext) return 1
  textMeasureContext.font = `700 ${fontSize}px Lora, serif`
  const words = String(name || '').split(/\s+/)
  let lines = 1
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (textMeasureContext.measureText(candidate).width <= availableWidth || !current) {
      current = candidate
    } else {
      lines += 1
      current = word
    }
  }
  return Math.min(3, lines)
}

export function getPrintContentMetrics(settings, sideKind, model) {
  const canvasWidth = CARD_PRINT_OUTPUT_WIDTH - (settings.borderWidth * 2)
  const horizontalPadding = settings.outerPadding * 2
  const contentWidth = canvasWidth - horizontalPadding
  const artHeight = sideKind === 'front' && model.artUrl
    ? Math.round((contentWidth - 20) * 0.75) + 20
    : 0
  const metaWidth = (model.meta?.length || 0) * 15.6
  const manaWidth = model.manaCost?.length ? Math.max(60, model.manaCost.length * 30) : 0
  const availableNameWidth = Math.max(120, contentWidth - metaWidth - manaWidth - 32)
  const nameLines = measureNameLines(model.name, settings.cardNameFontSize, availableNameWidth)
  const headerHeight = sideKind === 'front'
    ? Math.max(settings.cardNameFontSize, (settings.cardNameFontSize * nameLines) +
      (settings.headerVerticalPadding * 2))
    : 0
  const verticalPadding = settings.outerPadding * 2
  const gapCount = sideKind === 'front' ? (model.artUrl ? 2 : 1) : 0
  const artMargin = sideKind === 'front' && model.artUrl ? settings.artDescriptionGap : 0
  const fixedHeight = artHeight + headerHeight + verticalPadding +
    (settings.sectionGap * gapCount) + artMargin

  return {
    contentWidth,
    contentHeight: CARD_PRINT_OUTPUT_HEIGHT - (settings.borderWidth * 2) - fixedHeight,
    headerHeight,
  }
}

function applyMeasurementStyles(node, settings, sideKind, fontSize, model) {
  const metrics = getPrintContentMetrics(settings, sideKind, model)
  Object.assign(node.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: `${metrics.contentWidth}px`,
    height: `${metrics.contentHeight}px`,
    boxSizing: 'border-box',
    overflow: 'hidden',
    fontFamily: '"Lora", serif',
    fontSize: `${fontSize}px`,
    lineHeight: String(settings.descriptionLineHeight),
    padding: '0',
    border: '0',
    display: 'block',
  })
  node.style.setProperty('--print-content-padding', `${settings.contentPadding}px`)
  node.style.setProperty('--print-paragraph-spacing', `${settings.paragraphSpacing}px`)
  node.style.setProperty('--print-section-gap', `${settings.sectionGap}px`)
  node.style.setProperty('--print-improvement-badge-offset', `${settings.improvementBadgeOffset}px`)
  node.style.setProperty('--print-equipment-dice-spacing', `${settings.equipmentDiceSpacing}px`)
  node.classList.toggle(
    'print-card__measure--small-font',
    fontSize * (350 / CARD_PRINT_OUTPUT_WIDTH) < 12,
  )
}

function renderBlock(block, settings) {
  const element = document.createElement('div')
  element.className = `print-measure-block print-content-block ${block.className || ''}`
  element.style.setProperty('--print-paragraph-spacing', `${settings.paragraphSpacing}px`)
  element.innerHTML = block.html
  return element
}

function renderMeasurementGroups(blocks, settings, sideKind, model) {
  const groups = []
  for (const block of blocks) {
    if (block.className?.includes('print-improvement-block')) {
      const improvement = document.createElement('div')
      improvement.className = 'print-measure-section print-measure-section--improvement'
      improvement.appendChild(renderBlock(block, settings))
      groups.push(improvement)
      continue
    }
    const last = groups.at(-1)
    if (last?.classList.contains('print-measure-section--main')) {
      last.appendChild(renderBlock(block, settings))
    } else {
      const main = document.createElement('div')
      main.className = 'print-measure-section print-measure-section--main'
      if (sideKind === 'front' && model.topBadges.length) main.classList.add('print-measure-section--with-badges')
      main.appendChild(renderBlock(block, settings))
      groups.push(main)
    }
  }
  return groups
}

function waitForImage(image) {
  if (image.complete) {
    if (!image.naturalWidth) return Promise.reject(new Error(`Unable to load print image: ${image.src}`))
    return image.decode?.() || Promise.resolve()
  }
  return new Promise((resolve, reject) => {
    image.addEventListener('load', () => image.decode?.().then(resolve, reject) || resolve(), { once: true })
    image.addEventListener('error', () => reject(new Error(`Unable to load print image: ${image.src}`)), { once: true })
  })
}

async function waitForMeasurementImages(node) {
  await Promise.all([...node.querySelectorAll('img')].map(waitForImage))
}

async function blocksFit(blocks, settings, sideKind, fontSize, measureNode, model) {
  applyMeasurementStyles(measureNode, settings, sideKind, fontSize, model)
  measureNode.replaceChildren(...renderMeasurementGroups(blocks, settings, sideKind, model))
  await waitForMeasurementImages(measureNode)
  return measureNode.scrollHeight <= measureNode.clientHeight + 1
}

function getTextBoundaries(element) {
  const textNodes = []
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) textNodes.push(walker.currentNode)
  return textNodes
}

function textBoundary(nodes, offset) {
  let remaining = offset
  for (const node of nodes) {
    if (remaining <= node.textContent.length) return { node, offset: remaining }
    remaining -= node.textContent.length
  }
  const last = nodes.at(-1)
  return { node: last, offset: last?.textContent.length || 0 }
}

function sliceElementHtml(html, start, end) {
  const container = document.createElement('div')
  container.innerHTML = html
  const element = container.firstElementChild
  if (!element) return ''
  const nodes = getTextBoundaries(element)
  if (!nodes.length) return ''
  const startPoint = textBoundary(nodes, start)
  const endPoint = textBoundary(nodes, end)
  const range = document.createRange()
  range.setStart(startPoint.node, startPoint.offset)
  range.setEnd(endPoint.node, endPoint.offset)
  const clone = element.cloneNode(false)
  clone.appendChild(range.cloneContents())
  return clone.outerHTML
}

async function splitRichBlockToFit(block, pageBlocks, settings, sideKind, fontSize, measureNode, model) {
  if (block.type !== 'rich' || block.className?.includes('improvement')) return null
  const container = document.createElement('div')
  container.innerHTML = block.html
  const element = container.firstElementChild
  if (!element?.matches('p,h1,h2,h3,h4,h5,h6,blockquote')) return null
  const textLength = element.textContent.length
  if (textLength < 2) return null

  let low = 1
  let high = textLength - 1
  let split = 0
  let prefixHtml = ''
  while (low <= high) {
    const candidate = Math.floor((low + high) / 2)
    const html = sliceElementHtml(block.html, 0, candidate)
    const candidateBlock = { ...block, html }
    if (await blocksFit([...pageBlocks, candidateBlock], settings, sideKind, fontSize, measureNode, model)) {
      split = candidate
      prefixHtml = html
      low = candidate + 1
    } else {
      high = candidate - 1
    }
  }

  if (!split) return null
  const rawPrefix = element.textContent.slice(0, split)
  const wordBoundary = Math.max(
    rawPrefix.lastIndexOf(' '),
    rawPrefix.lastIndexOf('\n'),
  )
  if (wordBoundary > split * 0.6) {
    split = wordBoundary + 1
    prefixHtml = sliceElementHtml(block.html, 0, split)
  }
  const remainderHtml = sliceElementHtml(block.html, split, textLength)
  if (!remainderHtml) return null
  return {
    prefix: {
      ...block,
      id: `${block.id}-part-${split}`,
      className: `${block.className || ''} print-rich-fragment`,
      html: prefixHtml,
    },
    remainder: {
      ...block,
      id: `${block.id}-rest-${split}`,
      className: `${block.className || ''} print-rich-fragment print-rich-fragment--continued`,
      html: remainderHtml,
    },
  }
}

async function distributeBlocks(blocks, sideCapacity, settings, measureNode, model) {
  const pages = []
  const warnings = []
  let pageBlocks = []
  let sideKind = 'front'
  let sideIndex = 0
  const fontSizeForSide = (index) => normalizeCardPrintFontSize(
    model.printSideFontSizes?.[index] ?? model.printSideFontSizes?.at(-1),
  ) * (CARD_PRINT_OUTPUT_WIDTH / 350)

  const queue = [...blocks]
  while (queue.length) {
    const block = queue.shift()
    const candidate = [...pageBlocks, block]
    if (await blocksFit(candidate, settings, sideKind, fontSizeForSide(sideIndex), measureNode, model)) {
      pageBlocks.push(block)
      continue
    }

    const split = await splitRichBlockToFit(
      block,
      pageBlocks,
      settings,
      sideKind,
      fontSizeForSide(sideIndex),
      measureNode,
      model,
    )
    if (split) {
      pageBlocks.push(split.prefix)
      queue.unshift(split.remainder)
      pages.push({ kind: sideKind, blocks: pageBlocks })
      sideKind = 'continuation'
      sideIndex += 1
      pageBlocks = []
      if (pages.length >= sideCapacity) return null
      continue
    }

    if (!pageBlocks.length &&
      block.className?.includes('print-improvement-block') &&
      !await blocksFit([block], settings, sideKind, fontSizeForSide(sideIndex), measureNode, model)) {
      warnings.push(`An improvement exceeds the side at ${fontSizeForSide(sideIndex) * 350 / CARD_PRINT_OUTPUT_WIDTH}px`)
      pageBlocks = [block]
      continue
    }

    if (await blocksFit(pageBlocks, settings, sideKind, fontSizeForSide(sideIndex), measureNode, model) &&
      pageBlocks.length && pageBlocks.at(-1)?.id !== block.id) {
      pages.push({ kind: sideKind, blocks: pageBlocks })
      sideKind = 'continuation'
      sideIndex += 1
      pageBlocks = []
      queue.unshift(block)
      if (pages.length >= sideCapacity) return null
      continue
    }

    if (!pageBlocks.length && sideKind === 'front') {
      pages.push({ kind: sideKind, blocks: [] })
      sideKind = 'continuation'
      sideIndex += 1
      if (pages.length >= sideCapacity ||
        (!await blocksFit([block], settings, sideKind, fontSizeForSide(sideIndex), measureNode, model) &&
          !block.className?.includes('print-improvement-block'))) {
        return null
      }
      if (!await blocksFit([block], settings, sideKind, fontSizeForSide(sideIndex), measureNode, model)) {
        warnings.push(`An improvement exceeds the side at ${fontSizeForSide(sideIndex) * 350 / CARD_PRINT_OUTPUT_WIDTH}px`)
      }
      pageBlocks = [block]
      continue
    }

    pages.push({ kind: sideKind, blocks: pageBlocks })
    sideKind = 'continuation'
    sideIndex += 1
    if (!await blocksFit([block], settings, sideKind, fontSizeForSide(sideIndex), measureNode, model) &&
      block.className?.includes('print-improvement-block')) {
      warnings.push(`An improvement exceeds the side at ${fontSizeForSide(sideIndex) * 350 / CARD_PRINT_OUTPUT_WIDTH}px`)
    } else if (!await blocksFit([block], settings, sideKind, fontSizeForSide(sideIndex), measureNode, model)) {
      return null
    }
    pageBlocks = [block]

    if (pages.length >= sideCapacity) {
      return null
    }
  }

  if (pageBlocks.length) pages.push({ kind: sideKind, blocks: pageBlocks })
  return pages.length <= sideCapacity ? { sides: pages, warnings } : null
}

export async function paginatePrintModel(model, settings) {
  await document.fonts?.ready
  const measureNode = document.createElement('div')
  measureNode.setAttribute('aria-hidden', 'true')
  document.body.appendChild(measureNode)

  try {
    measureNode.className = 'print-card__measure'
    const blocks = model.blocks.length
      ? model.blocks
      : [{ id: 'empty', type: 'rich', html: '&nbsp;' }]
    const modelToPage = { ...model, blocks }

    const findBest = async (maxSides) => {
      const result = await distributeBlocks(modelToPage.blocks, maxSides, settings, measureNode, modelToPage)
      return result ? {
        fontSize: normalizeCardPrintFontSize(
          modelToPage.printSideFontSizes?.[0],
        ),
        sides: result.sides.map((side, index) => ({
          ...side,
          fontSize: normalizeCardPrintFontSize(
            modelToPage.printSideFontSizes?.[index] ||
            modelToPage.printSideFontSizes?.at(-1),
          ),
        })),
        warnings: result.warnings,
      } : null
    }

    const oneSide = await findBest(1)
    if (oneSide) {
      return {
        ...modelToPage,
        ...oneSide,
        headerHeight: getPrintContentMetrics(settings, 'front', modelToPage).headerHeight,
        warnings: oneSide.warnings,
      }
    }

    const twoSides = await findBest(2)
    if (twoSides) {
      return {
        ...modelToPage,
        ...twoSides,
        headerHeight: getPrintContentMetrics(settings, 'front', modelToPage).headerHeight,
        warnings: twoSides.warnings,
      }
    }

    for (let maxSides = 3; maxSides <= 8; maxSides += 1) {
      const result = await findBest(maxSides)
      if (result) {
        return {
          ...modelToPage,
          ...result,
          headerHeight: getPrintContentMetrics(settings, 'front', modelToPage).headerHeight,
          warnings: [...result.warnings, `Requires ${maxSides} sides`],
        }
      }
    }

    throw new Error(`"${model.name}" contains a description block too large for the selected font size`)
  } finally {
    measureNode.remove()
  }
}

export function paginationStats(layouts) {
  const counts = { one: 0, two: 0, many: 0, totalSides: 0 }
  let minFontSize = Infinity
  let maxFontSize = -Infinity
  for (const layout of layouts) {
    const sideCount = layout.sides.length
    if (sideCount === 1) counts.one += 1
    else if (sideCount === 2) counts.two += 1
    else counts.many += 1
    counts.totalSides += sideCount
    for (const side of layout.sides) {
      minFontSize = Math.min(minFontSize, side.fontSize)
      maxFontSize = Math.max(maxFontSize, side.fontSize)
    }
  }
  return {
    ...counts,
    minFontSize: Number.isFinite(minFontSize) ? minFontSize : null,
    maxFontSize: Number.isFinite(maxFontSize) ? maxFontSize : null,
  }
}
