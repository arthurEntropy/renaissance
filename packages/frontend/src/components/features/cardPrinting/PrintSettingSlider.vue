<template>
  <label class="print-setting-slider">
    <span>{{ label }}</span>
    <output>{{ modelValue }}{{ suffix }}</output>
    <input type="range" :value="modelValue" :min="min" :max="max" :step="step"
      @input="$emit('update:modelValue', Number($event.target.value))" />
  </label>
</template>

<script setup>
defineProps({
  modelValue: { type: Number, required: true },
  label: { type: String, required: true },
  min: { type: Number, required: true },
  max: { type: Number, required: true },
  step: { type: Number, default: 1 },
  suffix: { type: String, default: 'px' },
})
defineEmits(['update:modelValue'])
</script>

<style scoped>
.print-setting-slider {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--space-xs) var(--space-md);
  align-items: center;
}

.print-setting-slider span {
  font-weight: var(--font-weight-semibold);
}

.print-setting-slider output {
  font-variant-numeric: tabular-nums;
  color: var(--color-primary);
}

.print-setting-slider input {
  grid-column: 1 / -1;
  width: 100%;
  accent-color: var(--color-primary);
}
</style>
