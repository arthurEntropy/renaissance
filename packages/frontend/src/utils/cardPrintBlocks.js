import { sanitizeHtml } from '@/utils/sanitizeHtml'
import { autoLinkifyRolls } from '@/utils/autoLinkifyRolls'
import { autoLinkifyRanges } from '@/utils/autoLinkifyRanges'
import { MANA_BACKGROUND_IMAGES, ManaColor } from '@/constants/manaColors'
import { getManaCostColors } from '@/utils/calculateManaCost'
import { getDiceFontMaxClass } from '@/utils/diceFontUtils'
import { getCardPrintImageUrl } from '@/utils/cardPrintImageUrl'
import keepingIcon from '@/assets/icons/keeping/keeping.png'
import { normalizeCardPrintFontSizes } from '@shared/types'

const escapeHtml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;')

export function preparePrintHtml(html) {
  const prepared = autoLinkifyRanges(autoLinkifyRolls(sanitizeHtml(html || '')))
  if (!prepared) return ''
  const container = document.createElement('div')
  container.innerHTML = prepared
  container.querySelectorAll('.roll-link').forEach((link) => {
    const replacement = document.createElement('span')
    replacement.className = 'print-roll-text'
    replacement.innerHTML = link.innerHTML
    link.replaceWith(replacement)
  })
  container.querySelectorAll('img[src]').forEach((image) => {
    image.src = getCardPrintImageUrl(image.getAttribute('src'))
    image.setAttribute('crossorigin', 'anonymous')
  })
  return container.innerHTML
}

function cloneElementForPrint(element) {
  const clone = element.cloneNode(true)
  return clone.outerHTML
}

function splitRichHtml(html, prefix) {
  const prepared = preparePrintHtml(html)
  if (!prepared) return []
  const container = document.createElement('div')
  container.innerHTML = prepared
  if (prefix === 'successes') {
    container.querySelectorAll('p').forEach((paragraph) => {
      const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT)
      const node = walker.nextNode()
      const match = node?.textContent.match(/^(\s*)([✨🌞💀])/u)
      if (!match) return
      const marker = document.createElement('span')
      marker.className = 'print-success-marker'
      marker.textContent = match[2]
      node.replaceWith(
        document.createTextNode(match[1]),
        marker,
        document.createTextNode(node.textContent.slice(match[0].length)),
      )
    })
  }
  const children = [...container.childNodes].filter((node) =>
    node.nodeType !== Node.TEXT_NODE || node.textContent.trim(),
  )

  return children.flatMap((node, index) => {
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return [{
        id: `${prefix}-${index}`,
        type: 'rich',
        html: `<p>${escapeHtml(node.textContent)}</p>`,
      }]
    }

    let htmlParts = []
    if (node.matches('ul,ol') && node.children.length > 1) {
      htmlParts = [...node.children].map((child) => {
        const list = node.cloneNode(false)
        list.appendChild(child.cloneNode(true))
        return cloneElementForPrint(list)
      })
    } else if (node.matches('table')) {
      const bodyRows = [...node.querySelectorAll('tbody > tr')]
      const rows = bodyRows.length ? bodyRows : [...node.querySelectorAll('tr')]
      if (rows.length > 3) {
        for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 3) {
          const table = node.cloneNode(false)
          const thead = node.querySelector('thead')
          if (thead) table.appendChild(thead.cloneNode(true))
          const tbody = document.createElement('tbody')
          rows.slice(rowIndex, rowIndex + 3).forEach((row) => tbody.appendChild(row.cloneNode(true)))
          table.appendChild(tbody)
          htmlParts.push(cloneElementForPrint(table))
        }
      }
    }

    if (!htmlParts.length) htmlParts = [cloneElementForPrint(node)]
    return htmlParts.map((htmlPart, partIndex) => ({
      id: `${prefix}-${index}-${partIndex}`,
      type: 'rich',
      html: htmlPart,
    }))
  })
}

function sectionBlock(id, html, className = '') {
  return { id, type: 'section', className, html }
}

function costHtml(value, suffix) {
  return `<span class="print-inline-cost">${escapeHtml(value)}${suffix}</span>`
}

function keepingCostHtml(value) {
  return `<span class="print-inline-cost print-keeping-cost">${escapeHtml(value)} <img src="${keepingIcon}" alt="keeping"></span>`
}

function appendImprovements(blocks, improvements = []) {
  [...improvements]
    .sort((left, right) => (left.xpCost || 0) - (right.xpCost || 0))
    .forEach((improvement, index) => {
      const prefix = `improvement-${improvement.id || index}`
      blocks.push(sectionBlock(
        prefix,
        `<strong class="print-improvement-title">${escapeHtml(improvement.name)}</strong>` +
        `<div class="print-improvement-description">${preparePrintHtml(improvement.description)}` +
        `${improvement.xpCost !== undefined && improvement.xpCost !== null ? costHtml(improvement.xpCost, ' XP') : ''}</div>`,
        'print-improvement-block',
      ))
    })
}

function manaBackground(item) {
  if (!item.manaCost) return null
  const colors = getManaCostColors(item.manaCost)
  const key = colors.size === 0
    ? ManaColor.COLORLESS
    : colors.size === 1 ? [...colors][0] : ManaColor.MULTICOLOR
  return MANA_BACKGROUND_IMAGES[key] || null
}

function printBadge(label, color = 'rgba(6, 182, 212, 0.8)') {
  return { label, color }
}

function schoolBadge(school) {
  if (!school?.name) return null
  const color = school.color
  if (!/^#[0-9a-f]{6}$/i.test(color || '')) return printBadge(school.name)
  const red = parseInt(color.slice(1, 3), 16)
  const green = parseInt(color.slice(3, 5), 16)
  const blue = parseInt(color.slice(5, 7), 16)
  return printBadge(school.name, `rgba(${red}, ${green}, ${blue}, 0.8)`)
}

export function createAbilityPrintModel(ability, context) {
  const printSideFontSizes = normalizeCardPrintFontSizes(
    ability.printSideFontSizes,
    ability.printDescriptionFontSize,
  )
  const metaParts = []
  if (ability.actionCost) {
    const actionType = context.actionCostsStore.getById(ability.actionCost)
    if (actionType) metaParts.push(actionType.name.toLowerCase())
  }
  if (ability.mpCost !== undefined && ability.mpCost !== null) metaParts.push(`${ability.mpCost} MP`)

  const badges = []
  if (ability.isMagical) {
    if (ability.isCharm) badges.push(printBadge('CHARM', 'color-mix(in srgb, var(--color-charm) 80%, transparent)'))
    else if (ability.isCurse) badges.push(printBadge('CURSE', 'color-mix(in srgb, var(--color-curse) 80%, transparent)'))
    else badges.push(printBadge('SPELL'))
  }
  if (ability.school) badges.push(schoolBadge(context.abilitySchoolsStore.getById(ability.school)))

  const blocks = splitRichHtml(ability.description, 'description')
  const augment = ability.biomeTagsAugment || []
  const inhibit = ability.biomeTagsInhibit || []
  if (augment.length || inhibit.length) {
    blocks.push({
      ...sectionBlock('biome-tags', ''),
      className: 'print-biome-tags',
      augmentTags: augment,
      inhibitTags: inhibit,
    })
  }
  if (ability.successes) {
    blocks.push(sectionBlock(
      'success-divider',
      '<span class="print-success-divider__line"></span>' +
      '<span class="print-success-divider__button"><span>🌞</span><span>✨</span><span>💀</span></span>',
      'print-success-divider',
    ))
    blocks.push(...splitRichHtml(ability.successes, 'successes').map((block, index) => ({
      ...block,
      className: index === 0 ? 'print-successes print-successes--first' : 'print-successes',
    })))
  }
  appendImprovements(blocks, ability.improvements)

  return {
    id: ability.id,
    name: ability.name || 'Unnamed Ability',
    itemType: 'ability',
    meta: metaParts.join(', '),
    manaCost: ability.manaCost || '',
    artUrl: getCardPrintImageUrl(ability.artUrl),
    backgroundUrl: getCardPrintImageUrl(manaBackground(ability) ||
      context.sourcesStore.getSourceById(ability.source)?.cardBackgroundImage || ''),
    topBadges: badges.filter(Boolean),
    mainCostHtml: ability.xpCost !== undefined && ability.xpCost !== null
      ? costHtml(ability.xpCost, ' XP') : '',
    hasDifficulty: !!ability.hasDifficulty,
    printSideFontSizes,
    blocks,
  }
}

function equipmentProperties(item, context) {
  const categoryParts = []
  const type = context.equipmentTypesStore.getById(item.type)
  const subtype = context.equipmentSubtypesStore.getById(item.subtype)
  const grade = context.equipmentGradesStore.getById(item.grade)
  if (type && type.name?.toLowerCase() !== 'item') {
    categoryParts.push(type.name)
    if (subtype) categoryParts.push(subtype.name)
    if (grade) categoryParts.push(grade.name)
  }

  const properties = []
  if (item.reach > 0) properties.push(`Reach: ${item.reach} ft`)
  if (item.range) {
    const range = context.equipmentRangesStore.getById(item.range)
    if (range) properties.push(`Range: ${range.name}`)
  }
  if (item.twoHanded) properties.push('Two-Handed')
  if (item.thrown) properties.push('Thrown')
  if (item.projectile) properties.push('Projectile')
  if (item.finesse) properties.push('Finesse')
  if (item.piercing) properties.push('Piercing')

  return {
    category: categoryParts.join(' - '),
    properties: properties.join('  |  '),
  }
}

function diceHtml(label, dice) {
  const icons = (dice || []).length
    ? dice.map((die) => `<i class="${getDiceFontMaxClass(die)}"></i>`).join('')
    : '<span>none</span>'
  return `<div class="print-dice-group"><strong>${label}</strong><span>${icons}</span></div>`
}

export function createEquipmentPrintModel(equipment, context) {
  const printSideFontSizes = normalizeCardPrintFontSizes(
    equipment.printSideFontSizes,
    equipment.printDescriptionFontSize,
  )
  const keeping = equipment.keeping ? context.keepingStore.getById(equipment.keeping) : null
  const { category, properties } = equipmentProperties(equipment, context)
  const blocks = []
  if (category) blocks.push(sectionBlock('category', `<em>${escapeHtml(category)}</em>`, 'print-equipment-meta print-equipment-category'))
  if (properties) blocks.push(sectionBlock('properties', `<em>${escapeHtml(properties)}</em>`, 'print-equipment-meta print-equipment-properties'))
  if (equipment.defenseBonus > 0) {
    blocks.push(sectionBlock('defense', `<strong>+${equipment.defenseBonus} Defense</strong>`, 'print-defense'))
  }
  if (equipment.engagementDice?.length || equipment.damageDice?.length) {
    blocks.push(sectionBlock(
      'dice',
      `<div class="print-dice-row">${diceHtml('Engagement', equipment.engagementDice)}<span class="print-dice-divider"></span>${diceHtml('Damage', equipment.damageDice)}</div>`,
    ))
  }
  const engagementSuccesses = (equipment.engagementSuccesses || [])
    .map((id) => context.engagementSuccessesStore.items.find((item) => item.id === id))
    .filter(Boolean)
  if (engagementSuccesses.length) {
    blocks.push(sectionBlock(
      'engagement-successes',
      `<div class="print-chip-row">${engagementSuccesses.map((success) => `<span class="print-chip">${escapeHtml(success.name)}</span>`).join('')}</div>`,
    ))
  }
  blocks.push(...splitRichHtml(equipment.description, 'description'))
  if (equipment.successes) {
    blocks.push(sectionBlock(
      'success-divider',
      '<span class="print-success-divider__line"></span>' +
      '<span class="print-success-divider__button"><span>🌞</span><span>✨</span><span>💀</span></span>',
      'print-success-divider',
    ))
    blocks.push(...splitRichHtml(equipment.successes, 'successes').map((block, index) => ({
      ...block,
      className: index === 0 ? 'print-successes print-successes--first' : 'print-successes',
    })))
  }
  appendImprovements(blocks, equipment.improvements)

  const badges = []
  if (equipment.isMagical) badges.push(printBadge('MAGIC'))
  if (equipment.requiresAttunement) {
    badges.push(printBadge('REQUIRES ATTUNEMENT', 'color-mix(in srgb, var(--color-attunement) 80%, transparent)'))
  }
  if (equipment.school) badges.push(schoolBadge(context.abilitySchoolsStore.getById(equipment.school)))

  return {
    id: equipment.id,
    name: equipment.name || 'Unnamed Equipment',
    itemType: 'equipment',
    meta: equipment.weight ? `${equipment.weight} ${equipment.weight === 1 ? 'lb' : 'lbs'}` : '',
    manaCost: '',
    artUrl: getCardPrintImageUrl(equipment.artUrl),
    backgroundUrl: getCardPrintImageUrl(
      context.sourcesStore.getSourceById(equipment.source)?.cardBackgroundImage ||
      keeping?.imageUrl || '',
    ),
    topBadges: badges.filter(Boolean),
    mainCostHtml: keeping?.cost !== undefined && keeping?.cost !== null
      ? keepingCostHtml(keeping.cost) : '',
    hasDifficulty: !!equipment.hasDifficulty,
    printSideFontSizes,
    blocks,
  }
}
