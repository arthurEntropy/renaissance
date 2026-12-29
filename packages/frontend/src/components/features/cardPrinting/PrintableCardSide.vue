<template>
  <div class="print-card" :class="{
      'print-card--small-font': fontSize < 12,
      'print-card--with-art': !!model.artUrl,
    }" :style="cardStyle"
    :data-print-side="sideIndex" :data-print-item="model.id">
    <div class="print-card__frame" :style="frameStyle">
      <template v-if="kind === 'front'">
        <header class="print-card__header"
          :style="{ '--print-name-size': `${settings.cardNameFontSize}px`, minHeight: `${model.headerHeight}px` }">
          <strong class="print-card__name">{{ model.name }}</strong>
          <span class="print-card__meta">{{ model.meta }}</span>
          <ManaCostDisplay v-if="model.manaCost" :cost="model.manaCost" class="print-card__mana" />
          <span v-if="model.hasDifficulty" class="print-card__difficulty"><span></span></span>
        </header>

        <div v-if="model.artUrl" class="print-card__art-frame">
          <img :src="model.artUrl" :alt="model.name" class="print-card__art" crossorigin="anonymous" />
        </div>
      </template>

      <div v-if="kind !== 'back'" class="print-card__description" :style="descriptionStyle">
        <div v-for="group in blockGroups" :key="group.key" class="print-card__description-section" :class="[group.className, {
          'print-card__description-section--single': kind === 'front',
          'print-card__description-section--with-badges':
            kind === 'front' && model.topBadges.length && group.className.includes('main')
        }]">
          <div v-if="kind === 'front' && model.topBadges.length && group.className.includes('main')"
            class="print-card__badges">
            <span v-for="badge in model.topBadges" :key="badge.label" class="print-card__badge"
              :style="{ '--badge-color': badge.color }">{{ badge.label }}</span>
          </div>
          <template v-for="block in group.blocks" :key="block.id">
            <div v-if="block.className === 'print-biome-tags'" class="print-card__block print-content-block"
              :class="block.className">
              <BiomeTagDisplay :augment-tags="block.augmentTags" :inhibit-tags="block.inhibitTags" />
            </div>
            <div v-else class="print-card__block print-content-block" :class="block.className"
              v-html="block.html"></div>
          </template>
        </div>
      </div>

      <span v-if="kind === 'front' && model.mainCostHtml" class="print-card__main-cost"
        v-html="model.mainCostHtml"></span>
      <span v-if="hasNextSide" class="print-card__turnover">
        <ArrowUturnDownIcon class="print-card__turnover-icon" />
      </span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { ArrowUturnDownIcon } from '@heroicons/vue/24/outline'
import ManaCostDisplay from '@/components/ui/mana/ManaCostDisplay.vue'
import BiomeTagDisplay from '@/components/ui/biome/BiomeTagDisplay.vue'
import './cardPrintContent.css'
import {
  CARD_PRINT_OUTPUT_HEIGHT,
  CARD_PRINT_OUTPUT_WIDTH,
} from '@shared/types'

const props = defineProps({
  model: { type: Object, required: true },
  blocks: { type: Array, required: true },
  kind: { type: String, required: true },
  sideIndex: { type: Number, required: true },
  sideCount: { type: Number, required: true },
  settings: { type: Object, required: true },
  fontSize: { type: Number, required: true },
})

const blockGroups = computed(() => {
  const groups = []
  for (const block of props.blocks) {
    if (block.className?.includes('print-improvement-block')) {
      groups.push({
        key: block.id,
        className: 'print-card__description-section--improvement',
        blocks: [block],
      })
      continue
    }
    const last = groups.at(-1)
    if (last && !last.className.includes('improvement')) last.blocks.push(block)
    else groups.push({
      key: `${block.id}-main`,
      className: 'print-card__description-section--main',
      blocks: [block],
    })
  }
  return groups
})

const hasNextSide = computed(() => props.sideIndex < props.model.sides.length - 1)
const cardStyle = computed(() => ({
  width: `${CARD_PRINT_OUTPUT_WIDTH}px`,
  height: `${CARD_PRINT_OUTPUT_HEIGHT}px`,
  padding: `${props.settings.borderWidth}px`,
}))
const frameStyle = computed(() => ({
  '--print-outer-padding': `${props.settings.outerPadding}px`,
  '--print-content-padding': `${props.settings.contentPadding}px`,
  '--print-section-gap': `${props.settings.sectionGap}px`,
  '--print-art-description-gap': `${props.settings.artDescriptionGap}px`,
  '--print-header-padding': `${props.settings.headerVerticalPadding}px`,
  '--print-difficulty-badge-size': `${props.settings.difficultyBadgeSize}px`,
  '--print-difficulty-badge-offset': `${props.settings.difficultyBadgeOffset}px`,
  '--print-improvement-badge-offset': `${props.settings.improvementBadgeOffset}px`,
  '--print-equipment-dice-spacing': `${props.settings.equipmentDiceSpacing}px`,
  '--print-paragraph-spacing': `${props.settings.paragraphSpacing}px`,
  backgroundImage: props.model.backgroundUrl
    ? `linear-gradient(rgba(0,0,0,.2), rgba(0,0,0,.2)), url("${props.model.backgroundUrl}")`
    : 'linear-gradient(#101010, #101010)',
}))
const descriptionStyle = computed(() => ({
  fontSize: `${props.fontSize * (CARD_PRINT_OUTPUT_WIDTH / 350)}px`,
  lineHeight: props.settings.descriptionLineHeight,
  '--print-description-top-padding': `${props.settings.contentPadding}px`,
}))
</script>

<style scoped>
.print-card {
  flex: 0 0 auto;
  box-sizing: border-box;
  color: var(--color-text-primary);
  background: var(--color-black);
  overflow: hidden;
}

.print-card__description-section--main.print-card__description-section--with-badges {
  padding-top: calc(var(--print-content-padding) + 36px);
}

.print-card[data-print-side='0'] .print-card__description-section--main:last-child {
  flex: 1 1 auto;
}

.print-card__frame {
  position: relative;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: var(--print-section-gap);
  padding: var(--print-outer-padding);
  background-size: cover;
  background-position: center;
  border: 0;
  overflow: hidden;
  isolation: isolate;
  border-bottom-left-radius: 11px;
}

.print-card__main-cost {
  position: absolute;
  left: 0;
  bottom: 0;
  z-index: 4;
  pointer-events: none;
  font-size: 30px;
}

.print-card__main-cost :deep(.print-inline-cost) {
  position: relative;
  left: auto;
  bottom: auto;
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  border-bottom-left-radius: 11px;
}

.print-card__frame::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  box-shadow:
    inset 5px 5px 4px var(--overlay-white-medium),
    inset -5px -5px 4px var(--overlay-black-medium);
}

.print-card__frame::before {
  content: '';
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, .12);
  z-index: -1;
}

.print-card__header {
  flex: 0 0 auto;
  position: relative;
  padding-block: max(0px, var(--print-header-padding));
  margin-block: min(0px, var(--print-header-padding));
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 16px;
}

.print-card__name {
  flex: 1;
  min-width: 0;
  font-size: var(--print-name-size);
  line-height: 1;
  word-break: break-word;
  text-shadow: 3px 3px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000;
}

.print-card__meta {
  font-size: 28px;
  font-weight: var(--font-weight-bold);
  text-shadow: 2px 2px 0 #000;
  white-space: nowrap;
  -webkit-text-stroke: 3px var(--color-black);
  paint-order: stroke fill;
}

.print-card__mana {
  font-size: 28px;
  white-space: nowrap;
}

.print-card__mana :deep(.mana-symbol) {
  width: 28px;
  height: 28px;
  font-size: 22px;
}

.print-card__mana :deep(.mana-symbol *) {
  -webkit-text-stroke: 0;
  text-shadow: none;
}

.print-card__art-frame {
  flex: 0 0 auto;
  margin-top: 0;
  padding: 10px;
  border-top: 1px solid var(--overlay-black-heavy);
  border-left: 1px solid var(--overlay-black-heavy);
  border-right: 1px solid var(--overlay-black-subtle);
  border-bottom: 1px solid var(--overlay-black-subtle);
  background: rgba(0, 0, 0, .2);
  box-shadow:
    inset 10px 10px 6px var(--overlay-black-medium),
    inset -10px -10px 6px var(--overlay-white-heavy);
}

.print-card__art {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  border-radius: 2px;
}

.print-card__description {
  flex: 1 1 auto;
  min-height: 0;
  box-sizing: border-box;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--print-section-gap);
  overflow: hidden;
  text-align: left;
  background: transparent;
}

.print-card--with-art[data-print-side='0'] .print-card__description {
  margin-top: var(--print-art-description-gap);
}

.print-card__description-section--main {
  position: relative;
  flex: 0 0 auto;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: var(--print-content-padding);
  background: rgba(0, 0, 0, .78);
  border: 1px solid rgba(0, 0, 0, .9);
  border-radius: 8px;
  box-shadow: inset 2px 2px 8px rgba(255, 255, 255, .16), inset -2px -2px 8px rgba(0, 0, 0, .5);
}

.print-card__description-section--single {
  justify-content: center;
}

.print-card__description-section--improvement {
  flex: 0 0 auto;
}

.print-card__description-section--improvement:not(:last-child) {
  margin-bottom: max(0px, var(--print-improvement-badge-offset));
}

.print-card__description-section--improvement .print-card__block {
  background: transparent;
}

.print-card__badges {
  position: absolute;
  top: 0;
  left: 50%;
  display: flex;
  gap: 8px;
  transform: translateX(-50%);
  z-index: 2;
  pointer-events: none;
}

.print-card__badge {
  position: relative;
  isolation: isolate;
  padding: 6px 21px;
  color: var(--color-black);
  font-size: 21px;
  font-weight: var(--font-weight-bold);
  letter-spacing: .06em;
  line-height: 1.4;
  text-transform: uppercase;
  white-space: nowrap;
}

.print-card__badge::after {
  content: '';
  position: absolute;
  inset: 0 0 -15px;
  z-index: -1;
  background: var(--badge-color);
  clip-path: polygon(0 0,
      100% 0,
      100% calc(100% - 15px),
      calc(50% + 21px) calc(100% - 15px),
      50% 100%,
      calc(50% - 21px) calc(100% - 15px),
      0 calc(100% - 15px));
}

.print-card__block.print-rich-fragment :deep(h1),
.print-card__block.print-rich-fragment :deep(h2),
.print-card__block.print-rich-fragment :deep(h3),
.print-card__block.print-rich-fragment :deep(h4),
.print-card__block.print-rich-fragment :deep(h5),
.print-card__block.print-rich-fragment :deep(h6),
.print-card__block.print-rich-fragment :deep(blockquote) {
  margin: 0;
}

.print-card__block :deep(.print-improvement-title) {
  display: block;
  margin: 0 0 .35em;
  font-size: 1em;
  color: var(--color-text-primary);
  -webkit-text-stroke: 6px var(--color-black);
  paint-order: stroke fill;
}

.print-card__block :deep(.print-improvement-description) {
  position: relative;
  box-sizing: border-box;
  padding: var(--print-content-padding);
  background: rgba(0, 0, 0, .78);
  border: 1px solid rgba(0, 0, 0, .9);
  border-radius: 8px;
  box-shadow: inset 2px 2px 8px rgba(255, 255, 255, .16), inset -2px -2px 8px rgba(0, 0, 0, .5);
}

.print-card__block :deep(.print-inline-cost) {
  position: absolute;
  left: 0;
  bottom: 0;
  display: inline-flex;
  align-items: center;
  padding: 4px 17px;
  color: var(--color-black);
  background: var(--color-primary);
  font-weight: var(--font-weight-bold);
  border-top-right-radius: 21px;
  border-bottom-left-radius: 11px;
  white-space: nowrap;
}

.print-card__block :deep(.print-improvement-description .print-inline-cost) {
  bottom: calc(-1 * var(--print-improvement-badge-offset));
}

.print-card__block.print-biome-tags {
  padding-top: .35em;
  padding-bottom: .5em;
}

.print-card__block.print-biome-tags :deep(.biome-influence-display) {
  padding-inline: 0;
  zoom: 2.142857;
}

.print-card__block.print-successes--first,
.print-card__block :deep(.print-success-divider) {
  position: relative;
  min-height: 1px;
}

.print-card__block.print-success-divider {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 1.7em;
  margin: .8333em 0;
}

.print-card__block.print-success-divider:first-child {
  margin-top: 0;
}

.print-card__block.print-success-divider :deep(.print-success-divider__line) {
  position: absolute;
  top: 50%;
  inset-inline: 0;
  display: block;
  height: 1px;
  transform: translateY(-50%);
  background: linear-gradient(to right,
      transparent,
      var(--color-border-primary) 20%,
      var(--color-border-primary) 80%,
      transparent);
}

.print-card__block.print-success-divider :deep(.print-success-divider__button) {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 5em;
  min-height: 1.9615em;
  box-sizing: border-box;
  padding: .1923em;
  color: var(--color-text-primary);
  background: var(--color-black);
  border: 1px solid var(--color-gray-medium);
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-sm);
  letter-spacing: .0769em;
  font-size: .8667em;
}

.print-card--small-font .print-card__block.print-success-divider :deep(.print-success-divider__button) {
  gap: .28em;
}

.print-card__block :deep(.print-success-marker) {
  display: inline-block;
  margin-right: .22em;
}

.print-card__block :deep(.print-roll-text),
.print-card__block :deep(.roll-link) {
  color: var(--color-primary);
}

.print-card__turnover {
  position: absolute;
  bottom: var(--print-outer-padding);
  right: var(--print-outer-padding);
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  width: 44px;
  height: 44px;
  box-sizing: border-box;
  padding: 0 1px 3px 0;
  z-index: 2;
  color: var(--color-black);
  background: var(--color-text-primary);
  clip-path: polygon(100% 0, 100% 100%, 0 100%);
  font-weight: var(--font-weight-bold);
}

.print-card__turnover-icon {
  width: 21px;
  height: 21px;
  overflow: visible;
  stroke-width: 2.5;
  transform: scaleX(-1);
  filter: drop-shadow(0 0 .25px currentColor);
}

.print-card__difficulty {
  position: absolute;
  top: calc(50% + var(--print-difficulty-badge-offset));
  left: 50%;
  width: var(--print-difficulty-badge-size);
  height: var(--print-difficulty-badge-size);
  box-sizing: border-box;
  transform: translate(-50%, -50%) rotate(45deg);
  z-index: 5;
  border: 4px solid var(--color-border-primary);
  background: rgba(255, 255, 255, .75);
}
</style>

<style>
.print-card__measure {
  color: var(--color-text-primary);
}

.print-card__measure {
  display: flex !important;
  flex-direction: column;
  gap: var(--print-section-gap);
}

.print-measure-section--main {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: var(--print-content-padding);
  background: rgba(0, 0, 0, .78);
  border: 1px solid rgba(0, 0, 0, .9);
  border-radius: 8px;
}

.print-measure-section--with-badges {
  padding-top: calc(var(--print-content-padding) + 36px);
}

.print-measure-section--improvement {
  flex: 0 0 auto;
}

.print-measure-section--improvement:not(:last-child) {
  margin-bottom: max(0px, var(--print-improvement-badge-offset, 0px));
}

.print-measure-block p:last-child {
  margin-bottom: var(--print-paragraph-spacing, 13.5px);
}

.print-measure-block.print-biome-tags {
  min-height: 68px;
}

.print-measure-block.print-success-divider span {
  box-sizing: border-box;
}

.print-measure-block.print-success-divider {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 1.7em;
  margin: .8333em 0;
}

.print-measure-block.print-success-divider:first-child {
  margin-top: 0;
}

.print-measure-block.print-success-divider .print-success-divider__line {
  position: absolute;
  top: 50%;
  inset-inline: 0;
  display: block;
  height: 1px;
  transform: translateY(-50%);
  background: linear-gradient(to right,
      transparent,
      var(--color-border-primary) 20%,
      var(--color-border-primary) 80%,
      transparent);
}

.print-measure-block .print-success-divider__button {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 5em;
  min-height: 1.9615em;
  box-sizing: border-box;
  padding: .1923em;
  color: var(--color-text-primary);
  background: var(--color-black);
  border: 1px solid var(--color-gray-medium);
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-sm);
  letter-spacing: .0769em;
  font-size: .8667em;
}

.print-card__measure--small-font .print-success-divider__button {
  gap: .28em;
}

.print-measure-block .print-success-marker {
  display: inline-block;
  margin-right: .22em;
}

.print-measure-block .print-roll-text,
.print-measure-block .roll-link {
  color: var(--color-primary);
}

.print-improvement-title {
  display: block;
  margin: 0 0 .35em;
  font-size: 1em;
  color: var(--color-text-primary);
  -webkit-text-stroke: 6px var(--color-black);
  paint-order: stroke fill;
}

.print-improvement-description {
  position: relative;
  box-sizing: border-box;
  padding: var(--print-content-padding);
  margin-bottom: 0;
  background: rgba(0, 0, 0, .78);
  border: 1px solid rgba(0, 0, 0, .9);
  border-radius: 8px;
}

.print-card__measure .print-inline-cost {
  position: absolute;
  left: 0;
  bottom: 0;
  display: inline-block;
  padding: 4px 17px;
  color: var(--color-black);
  background: var(--color-primary);
  font-weight: var(--font-weight-bold);
  border-top-right-radius: 21px;
  border-bottom-left-radius: 11px;
  white-space: nowrap;
}

.print-card__measure .print-improvement-description .print-inline-cost {
  bottom: calc(-1 * var(--print-improvement-badge-offset, 0px));
}

.print-inline-cost {
  display: inline-block;
  padding: 4px 17px;
  color: var(--color-black);
  background: var(--color-primary);
  font-weight: var(--font-weight-bold);
  border-top-right-radius: 21px;
  border-bottom-left-radius: 11px;
  white-space: nowrap;
}

.print-keeping-cost img {
  width: 1em;
  height: 1em;
  margin-left: .15em;
  vertical-align: middle;
}

</style>
