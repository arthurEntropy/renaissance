<template>
  <section class="print-settings-controls">
    <button class="settings-heading" type="button" :aria-expanded="isExpanded"
      aria-controls="print-layout-settings-content" @click="isExpanded = !isExpanded">
      <strong>Layout settings</strong>
      <span v-if="isDirty">Unsaved global preview</span>
      <ChevronDownIcon class="settings-chevron" :class="{ 'settings-chevron--open': isExpanded }" />
    </button>
    <div v-if="isExpanded" id="print-layout-settings-content" class="settings-content">
      <div class="settings-fields">
        <PrintSettingSlider v-for="field in fields" :key="field.key" :label="field.label"
          v-model="draftSettings[field.key]" :min="field.min" :max="field.max" :step="field.step || 1"
          :suffix="field.suffix || 'px'" />
      </div>
      <div class="settings-actions">
        <ActionButton variant="neutral" size="small" text="Undo" :disabled="!canUndo" @click="undo" />
        <ActionButton variant="neutral" size="small" text="Redo" :disabled="!canRedo" @click="redo" />
        <ActionButton variant="neutral" size="small" text="Reset" :disabled="!isDirty" @click="resetDraft" />
        <ActionButton variant="primary" size="small" :text="isSaving ? 'Saving...' : 'Save globally'"
          :disabled="!isDirty || isSaving" @click="save" />
      </div>
      <p v-if="error" class="error-message">{{ error }}</p>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { ChevronDownIcon } from '@heroicons/vue/24/outline'
import { CARD_PRINT_SETTING_FIELDS, CARD_PRINT_SETTING_LIMITS } from '@shared/types'
import { useCardPrintSettingsStore } from '@/stores/cardPrintSettingsStore'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import PrintSettingSlider from './PrintSettingSlider.vue'

const store = useCardPrintSettingsStore()
const { draftSettings, isSaving, isDirty, error, canUndo, canRedo } = storeToRefs(store)
const isExpanded = ref(false)
const fields = computed(() => CARD_PRINT_SETTING_FIELDS.map((field) =>
  ({ ...field, ...CARD_PRINT_SETTING_LIMITS[field.key] })))
const resetDraft = () => store.resetDraft()
const undo = () => store.undo()
const redo = () => store.redo()
const save = () => store.save()
</script>

<style scoped>
.print-settings-controls {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  padding: var(--space-lg);
  border-radius: var(--radius-10);
  background: var(--overlay-black-heavy);
}

.settings-heading,
.settings-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
}

.settings-heading {
  width: 100%;
  padding: 0;
  color: inherit;
  background: transparent;
  border: 0;
  cursor: pointer;
  text-align: left;
}

.settings-heading span {
  margin-left: auto;
}

.settings-chevron {
  width: 20px;
  height: 20px;
  transition: transform .15s ease;
}

.settings-chevron--open {
  transform: rotate(180deg);
}

.settings-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.settings-heading span {
  color: var(--color-primary);
  font-size: var(--font-size-12);
}

.settings-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(180px, 1fr));
  gap: var(--space-md) var(--space-xl);
}

.settings-actions {
  justify-content: flex-end;
}

.error-message {
  margin: 0;
  color: var(--color-danger-text);
}

@media (max-width: 700px) {
  .settings-fields {
    grid-template-columns: 1fr;
  }
}
</style>
