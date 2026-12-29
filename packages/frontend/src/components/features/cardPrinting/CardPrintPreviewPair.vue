<template>
  <article class="print-pair" :class="{ 'print-pair--warning': layout.warnings.length }">
    <div class="print-pair__header">
      <label class="print-pair__select">
        <input type="checkbox" :checked="selected" @change="$emit('select', $event.target.checked)" />
        <span>{{ layout.name }}</span>
      </label>
      <FloatingActionButton class="print-pair__edit" :variant="FAB_TYPES.EDIT" :size="FAB_SIZES.SMALL"
        :visibility="FAB_VISIBILITIES.ALWAYS" title="Edit item" @click="$emit('edit')" />
    </div>
    <div class="print-pair__font-inputs">
      <label v-for="(side, index) in layout.sides" :key="index" class="print-pair__font-input">
        <span>Side {{ index + 1 }} size</span>
        <NumberInput :model-value="side.fontSize" :min="CARD_PRINT_FONT_LIMITS.min"
          :max="CARD_PRINT_FONT_LIMITS.max" :step="CARD_PRINT_FONT_LIMITS.step"
          size="small" @update:model-value="$emit('side-font-size', index, $event)" />
        <span>px</span>
      </label>
    </div>
    <div class="print-pair__sides">
      <div v-for="(side, index) in layout.sides" :key="index" class="print-pair__side">
        <div class="print-pair__scaled">
          <PrintableCardSide :model="layout" :blocks="side.blocks"
            :kind="side.kind" :side-index="index" :side-count="layout.sides.length + (layout.sides.length % 2)"
            :settings="settings"
            :font-size="side.fontSize" />
        </div>
        <ActionButton variant="outline" size="small"
          :text="`Download ${index === 0 ? 'front' : `side ${index + 1}`}`"
          @click="downloadSide(index, $event)" />
      </div>
      <div v-if="layout.sides.length % 2 === 1" class="print-pair__side">
        <div class="print-pair__scaled print-pair__back-preview">
          <PrintableCardSide :model="layout" :blocks="[]" kind="back" :side-index="layout.sides.length"
            :side-count="layout.sides.length + 1" :settings="settings"
            :font-size="layout.sides.at(-1).fontSize" />
        </div>
        <ActionButton variant="outline" size="small" text="Download back" @click="downloadBack($event)" />
      </div>
    </div>
    <p v-if="layout.warnings.length" class="print-pair__warning">{{ layout.warnings.join(', ') }}</p>
  </article>
</template>

<script setup>
import PrintableCardSide from './PrintableCardSide.vue'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import NumberInput from '@/components/ui/forms/NumberInput.vue'
import FloatingActionButton from '@/components/ui/buttons/FloatingActionButton.vue'
import { FAB_TYPES, FAB_SIZES, FAB_VISIBILITIES } from '@/constants/fab'
import { CARD_PRINT_FONT_LIMITS } from '@shared/types'

const props = defineProps({
  layout: { type: Object, required: true },
  settings: { type: Object, required: true },
  selected: { type: Boolean, default: true },
})
const emit = defineEmits(['select', 'download', 'side-font-size', 'edit'])

const downloadSide = (index, event) => {
  const pair = event.currentTarget.closest('.print-pair')
  const node = pair?.querySelectorAll('.print-card')[index]
  if (node) emit('download', index, node)
}

const downloadBack = (event) => {
  const pair = event.currentTarget.closest('.print-pair')
  const index = props.layout.sides.length
  const node = pair?.querySelectorAll('.print-card')[index]
  if (node) emit('download', index, node)
}
</script>

<style scoped>
.print-pair {
  position: relative;
  content-visibility: auto;
  contain-intrinsic-size: 760px 650px;
  padding: var(--space-md);
  border: 1px solid var(--color-gray-medium);
  border-radius: var(--radius-10);
  background: var(--color-bg-secondary);
}

.print-pair__header {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  margin-bottom: var(--space-sm);
}

.print-pair--warning {
  border-color: var(--color-warning);
}

.print-pair__select {
  display: flex;
  min-width: 0;
  gap: var(--space-sm);
  align-items: center;
  cursor: pointer;
}

.print-pair__font-input {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  margin-bottom: var(--space-md);
  font-weight: var(--font-weight-semibold);
}

.print-pair__font-inputs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-md);
}

.print-pair__select span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: var(--font-weight-bold);
}

.print-pair__sides {
  display: flex;
  gap: var(--space-sm);
  overflow-x: auto;
}

.print-pair__side {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-xs);
}

.print-pair__scaled {
  position: relative;
  width: 350px;
  height: 490px;
  overflow: hidden;
  border-radius: 14px;
}

.print-pair__scaled :deep(.print-card) {
  position: absolute;
  left: 0;
  top: 0;
  transform: scale(.4666666667);
  transform-origin: top left;
}

.print-pair__back-preview {
  box-sizing: border-box;
}

.print-pair__warning {
  color: var(--color-warning);
  font-size: var(--font-size-12);
  margin: var(--space-sm) 0 0;
}
</style>
