<template>
    <CollapsibleAdminSection title="Reporting">
        <div class="reporting-panel">
            <ActionButton variant="primary" size="small" :text="isRunning ? 'Running...' : 'Run Report'"
                :disabled="isRunning" @click="runReport" />
            <p v-if="error" class="report-error" role="alert">{{ error }}</p>

            <div v-if="report" class="report-results">
                <!-- Skill mention counts -->
                <div class="report-section">
                    <h4 class="report-section-title">Skill Mention Counts</h4>
                    <p class="report-description">
                        Number of times each skill name appears in ability and equipment descriptions.
                    </p>
                    <div v-if="report.skillCounts.length" class="report-rows">
                        <div v-for="entry in report.skillCounts" :key="entry.skill" class="report-row">
                            <span class="report-label">{{ entry.skill }}</span>
                            <span class="report-value">{{ entry.count }}</span>
                        </div>
                    </div>
                    <p v-else class="report-empty">No skill mentions found.</p>
                </div>

                <!-- Roll vs. combination counts -->
                <div class="report-section">
                    <h4 class="report-section-title">Roll vs. Combinations</h4>
                    <p class="report-description">
                        Number of times each "Roll X vs Y" combination appears.
                    </p>
                    <div v-if="report.vsCounts.length > 0" class="report-rows">
                        <div v-for="entry in report.vsCounts" :key="entry.pair" class="report-row">
                            <span class="report-label">{{ entry.pair }}</span>
                            <span class="report-value">{{ entry.count }}</span>
                        </div>
                    </div>
                    <p v-else class="report-empty">No "vs" combinations found.</p>
                </div>
            </div>
        </div>
    </CollapsibleAdminSection>
</template>

<script setup>
import { ref } from 'vue'
import CollapsibleAdminSection from './CollapsibleAdminSection.vue'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import { useAbilitiesStore } from '@/stores/abilitiesStore'
import { useEquipmentStore } from '@/stores/equipmentStore'
import { SKILLS, VIRTUES } from '@shared/constants/characterConstants'
import apiCache from '@/services/api/cache'
import { buildAdminReport } from './adminReport'

const abilitiesStore = useAbilitiesStore()
const equipmentStore = useEquipmentStore()

function textFromHtml(html) {
    const template = document.createElement('template')
    template.innerHTML = html
    template.content.querySelectorAll('script, style').forEach(element => element.remove())
    template.content.querySelectorAll('p, div, li, br, h1, h2, h3, h4, h5, h6').forEach(element => {
        element.before(document.createTextNode(' '))
        element.after(document.createTextNode(' '))
    })
    return template.content.textContent
}

const isRunning = ref(false)
const report = ref(null)
const error = ref('')

async function runReport() {
    isRunning.value = true
    error.value = ''
    report.value = null
    try {
        apiCache.invalidate('get', '/abilities')
        apiCache.invalidate('get', '/equipment')
        await Promise.all([abilitiesStore.fetch(), equipmentStore.fetch()])
        report.value = buildAdminReport(
            abilitiesStore.abilities,
            equipmentStore.equipment,
            Object.values(SKILLS).map(skill => skill.label),
            Object.values(VIRTUES).map(virtue => virtue.label),
            textFromHtml
        )
    } catch (err) {
        error.value = `Unable to run report: ${err.message}`
    } finally {
        isRunning.value = false
    }
}
</script>

<style scoped>
.reporting-panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-lg);
}

.report-results {
    display: flex;
    flex-direction: column;
    gap: var(--space-xl);
}

.report-section {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
}

.report-section-title {
    font-size: var(--font-size-14);
    font-weight: var(--font-weight-bold);
    color: var(--color-text-primary);
    margin: 0;
}

.report-description {
    font-size: var(--font-size-12);
    color: var(--color-text-secondary);
    margin: 0;
}

.report-rows {
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.report-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 2px var(--space-sm);
    border-radius: var(--radius-5);
    font-size: var(--font-size-13);
}

.report-row:nth-child(odd) {
    background: var(--overlay-black-light);
}

.report-label {
    color: var(--color-text-primary);
}

.report-value {
    font-weight: var(--font-weight-bold);
    color: var(--color-accent-gold);
    min-width: 2.5rem;
    text-align: right;
}

.report-empty {
    font-size: var(--font-size-13);
    color: var(--color-text-secondary);
    font-style: italic;
    margin: 0;
}
.report-error { color: var(--color-danger); margin: 0; }
</style>
