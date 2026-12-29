<template>
  <section class="card-print-settings">
    <div class="section-heading">
      <div>
        <h2>Card Printing</h2>
        <p>Global layout settings for admin Print views.</p>
      </div>
      <div class="heading-actions">
        <ActionButton variant="neutral" size="small" text="Undo" :disabled="!canUndo" @click="undo" />
        <ActionButton variant="neutral" size="small" text="Redo" :disabled="!canRedo" @click="redo" />
        <ActionButton variant="neutral" size="small" text="Reset" :disabled="!isDirty" @click="resetDraft" />
        <ActionButton variant="primary" size="small" :text="isSaving ? 'Saving...' : 'Save'" :disabled="!isDirty || isSaving"
          @click="save" />
      </div>
    </div>

    <div class="settings-grid">
      <div class="slider-settings">
        <PrintSettingSlider v-for="field in fields" :key="field.key" :label="field.label"
          v-model="draftSettings[field.key]" :min="field.min" :max="field.max" :step="field.step || 1"
          :suffix="field.suffix || 'px'" />
      </div>
    </div>

    <p v-if="error" class="error-message">{{ error }}</p>
  </section>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { CARD_PRINT_SETTING_FIELDS, CARD_PRINT_SETTING_LIMITS } from '@shared/types'
import { useCardPrintSettingsStore } from '@/stores/cardPrintSettingsStore'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import PrintSettingSlider from '@/components/features/cardPrinting/PrintSettingSlider.vue'

const store = useCardPrintSettingsStore()
const { draftSettings, isSaving, isDirty, error, canUndo, canRedo } = storeToRefs(store)

const fields = computed(() => CARD_PRINT_SETTING_FIELDS.map((field) =>
  ({ ...field, ...CARD_PRINT_SETTING_LIMITS[field.key] })))

const resetDraft = () => store.resetDraft()
const undo = () => store.undo()
const redo = () => store.redo()
const save = () => store.save()

onMounted(() => {
  store.ensureLoaded().catch(() => {})
})
</script>

<style scoped>
.card-print-settings {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.section-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-lg);
}

h2,
p {
  margin: 0;
}

.section-heading p {
  color: var(--color-text-secondary);
  margin-top: var(--space-xs);
}

.heading-actions {
  display: flex;
  gap: var(--space-sm);
}

.settings-grid {
  display: block;
}

.slider-settings {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.error-message {
  color: var(--color-danger-text);
}

</style>
