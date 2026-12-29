export const CARD_PRINT_OUTPUT_WIDTH = 750
export const CARD_PRINT_OUTPUT_HEIGHT = 1050
export const CARD_PRINT_SETTINGS_ID = 'card-print-settings'
export const CARD_PRINT_SETTINGS_VERSION = 8
export const CARD_PRINT_FONT_LIMITS = Object.freeze({
  min: 8,
  max: 18,
  step: 0.5,
})

export const CARD_PRINT_SETTING_LIMITS = Object.freeze({
  descriptionLineHeight: { min: 1, max: 1.6 },
  cardNameFontSize: { min: 28, max: 56 },
  outerPadding: { min: 16, max: 48 },
  contentPadding: { min: 0, max: 64 },
  sectionGap: { min: 6, max: 24 },
  artDescriptionGap: { min: 0, max: 32 },
  improvementBadgeOffset: { min: -16, max: 24 },
  paragraphSpacing: { min: 0, max: 24 },
  equipmentDiceSpacing: { min: 0, max: 48 },
  headerVerticalPadding: { min: -24, max: 16 },
  difficultyBadgeSize: { min: 24, max: 72 },
  difficultyBadgeOffset: { min: -24, max: 24 },
  borderWidth: { min: 18, max: 56 },
})

export const CARD_PRINT_SETTING_FIELDS = Object.freeze([
  { key: 'descriptionLineHeight', label: 'Description line height', step: 0.05, suffix: '' },
  { key: 'cardNameFontSize', label: 'Card name size' },
  { key: 'outerPadding', label: 'Outer padding' },
  { key: 'contentPadding', label: 'Description padding' },
  { key: 'sectionGap', label: 'Section spacing' },
  { key: 'paragraphSpacing', label: 'Paragraph spacing' },
  { key: 'artDescriptionGap', label: 'Art to description spacing' },
  { key: 'improvementBadgeOffset', label: 'Improvement badge vertical offset' },
  { key: 'equipmentDiceSpacing', label: 'Equipment dice vertical spacing' },
  { key: 'headerVerticalPadding', label: 'Header spacing above/below text' },
  { key: 'difficultyBadgeSize', label: 'Difficulty badge size' },
  { key: 'difficultyBadgeOffset', label: 'Difficulty badge vertical position' },
  { key: 'borderWidth', label: 'Black border width' },
])

export function createDefaultCardPrintSettings() {
  return {
    id: CARD_PRINT_SETTINGS_ID,
    version: CARD_PRINT_SETTINGS_VERSION,
    descriptionLineHeight: 1.2,
    cardNameFontSize: 34,
    outerPadding: 24,
    contentPadding: 32,
    sectionGap: 12,
    artDescriptionGap: 12,
    improvementBadgeOffset: 0,
    paragraphSpacing: 13.5,
    equipmentDiceSpacing: 17,
    headerVerticalPadding: 16,
    difficultyBadgeSize: 40,
    difficultyBadgeOffset: 0,
    borderWidth: 36,
  }
}

export function normalizeCardPrintSettings(value = {}) {
  const defaults = createDefaultCardPrintSettings()
  const normalized = { ...defaults }

  for (const [key, limits] of Object.entries(CARD_PRINT_SETTING_LIMITS)) {
    const candidate = Number(value[key])
    if (Number.isFinite(candidate)) {
      normalized[key] = Math.min(limits.max, Math.max(limits.min, candidate))
    }
  }

  return normalized
}

export function validateCardPrintSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return 'Print settings must be an object'
  }

  for (const [key, limits] of Object.entries(CARD_PRINT_SETTING_LIMITS)) {
    const candidate = value[key]
    if (typeof candidate !== 'number' || !Number.isFinite(candidate) ||
      candidate < limits.min || candidate > limits.max) {
      return `${key} must be between ${limits.min} and ${limits.max}`
    }
  }

  return null
}

export function normalizeCardPrintFontSize(value, fallback = 14) {
  const candidate = Number(value)
  const validCandidate = Number.isFinite(candidate) ? candidate : Number(fallback)
  const bounded = Number.isFinite(validCandidate) ? validCandidate : 14
  const clamped = Math.min(
    CARD_PRINT_FONT_LIMITS.max,
    Math.max(CARD_PRINT_FONT_LIMITS.min, bounded),
  )
  const steps = Math.round(
    (clamped - CARD_PRINT_FONT_LIMITS.min) / CARD_PRINT_FONT_LIMITS.step,
  )
  return CARD_PRINT_FONT_LIMITS.min + (steps * CARD_PRINT_FONT_LIMITS.step)
}

export function normalizeCardPrintFontSizes(value, fallback = 14) {
  const values = Array.isArray(value) && value.length ? value : [fallback]
  return values.map((candidate) => normalizeCardPrintFontSize(candidate, fallback))
}
