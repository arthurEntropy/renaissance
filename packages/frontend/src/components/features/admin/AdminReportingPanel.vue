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

                <div v-for="section in costSections" :key="section.key" class="report-section">
                    <h4 class="report-section-title">{{ section.title }}</h4>
                    <p class="report-description">
                        Count, total and average cost. Missing costs are excluded from averages.
                    </p>
                    <div class="cost-table-wrapper">
                        <table class="cost-table">
                            <thead><tr>
                                <th scope="col">Source</th>
                                <th v-for="column in costColumns" :key="column.key" scope="col"
                                    :aria-sort="sorts[section.key].key === column.key
                                        ? (sorts[section.key].direction === 'asc' ? 'ascending' : 'descending') : undefined">
                                    <button type="button" class="sort-header" @click="toggleSort(section.key, column.key)">
                                        {{ column.label }}
                                        <span v-if="sorts[section.key].key === column.key" aria-hidden="true">
                                            {{ sorts[section.key].direction === 'asc' ? '↑' : '↓' }}
                                        </span>
                                    </button>
                                </th>
                            </tr></thead>
                            <tbody>
                                <template v-for="row in sortedCostRows[section.key]" :key="row.id">
                                    <tr>
                                        <th scope="row">
                                            <button v-if="section.key === 'xp'" class="expand-button"
                                                :aria-expanded="expanded.has(row.id)" @click="toggleExpanded(row.id)">
                                                {{ expanded.has(row.id) ? '−' : '+' }} {{ row.name }}
                                            </button>
                                            <span v-else>{{ row.name }}</span>
                                        </th>
                                        <td>{{ row.count }}</td><td>{{ row.total }}</td>
                                        <td :title="row.missing ? `${row.missing} missing cost(s)` : undefined">{{ formatAverage(row) }}</td>
                                    </tr>
                                    <template v-if="section.key === 'xp' && expanded.has(row.id)">
                                        <tr v-for="kind in ['abilities', 'improvements']" :key="kind" class="breakdown-row">
                                            <th scope="row">{{ kind === 'abilities' ? 'Abilities' : 'Improvements' }}</th>
                                            <td>{{ row[kind].count }}</td><td>{{ row[kind].total }}</td>
                                            <td :title="row[kind].missing ? `${row[kind].missing} missing cost(s)` : undefined">{{ formatAverage(row[kind]) }}</td>
                                        </tr>
                                    </template>
                                </template>
                            </tbody>
                            <tfoot><tr>
                                <th scope="row">Total</th>
                                <td>{{ report.costs[section.key].total.count }}</td>
                                <td>{{ report.costs[section.key].total.total }}</td>
                                <td>{{ formatAverage(report.costs[section.key].total) }}</td>
                            </tr></tfoot>
                        </table>
                    </div>
                    <p v-if="report.costs[section.key].total.missing" class="report-description">
                        {{ report.costs[section.key].total.missing }} item(s) have no cost.
                    </p>
                </div>
            </div>
        </div>
    </CollapsibleAdminSection>
</template>

<script setup>
import { computed, ref } from 'vue'
import CollapsibleAdminSection from './CollapsibleAdminSection.vue'
import ActionButton from '@/components/ui/buttons/ActionButton.vue'
import { useAbilitiesStore } from '@/stores/abilitiesStore'
import { useEquipmentStore } from '@/stores/equipmentStore'
import { useConceptsStore } from '@/stores/conceptsStore'
import { useKeepingStore } from '@/stores/keepingStore'
import { SKILLS, VIRTUES } from '@shared/constants/characterConstants'
import apiCache from '@/services/api/cache'
import { buildAdminReport, buildCostReports, sortCostRows } from './adminReport'

const abilitiesStore = useAbilitiesStore()
const equipmentStore = useEquipmentStore()
const conceptsStore = useConceptsStore()
const keepingStore = useKeepingStore()
const costSections = [
    { key: 'xp', title: 'XP Cost by Mestiere' },
    { key: 'keeping', title: 'Keeping Cost by Culture' }
]
const costColumns = [
    { key: 'count', label: 'Count' },
    { key: 'total', label: 'Total' },
    { key: 'average', label: 'Average' }
]
const sorts = ref({
    xp: { key: null, direction: 'asc' },
    keeping: { key: null, direction: 'asc' }
})
const sortedCostRows = computed(() => Object.fromEntries(costSections.map(({ key }) => [
    key, sortCostRows(report.value.costs[key].rows, sorts.value[key].key, sorts.value[key].direction)
])))
const toggleSort = (section, key) => {
    const current = sorts.value[section]
    sorts.value[section] = {
        key,
        direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc'
    }
}
const expanded = ref(new Set())
const toggleExpanded = id => {
    const next = new Set(expanded.value)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    expanded.value = next
}
const formatAverage = row => row.average === null ? '—' : row.average.toFixed(2)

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
        apiCache.invalidate('get', '/concepts')
        apiCache.invalidate('get', '/keeping')
        await Promise.all([abilitiesStore.fetch(), equipmentStore.fetch(), conceptsStore.fetch(), keepingStore.fetch()])
        report.value = buildAdminReport(
            abilitiesStore.abilities,
            equipmentStore.equipment,
            Object.values(SKILLS).map(skill => skill.label),
            Object.values(VIRTUES).map(virtue => virtue.label),
            textFromHtml
        )
        report.value.costs = buildCostReports(
            abilitiesStore.abilities, equipmentStore.equipment,
            conceptsStore.mestieri, conceptsStore.cultures, keepingStore.items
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
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-xl);
    align-items: start;
}

.reporting-panel > :first-child { align-self: flex-start; }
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
.cost-table-wrapper { overflow-x: auto; }
.cost-table { width: 100%; border-collapse: collapse; font-size: var(--font-size-12); }
.cost-table th, .cost-table td { padding: var(--space-xs); text-align: right; }
.cost-table th:first-child { text-align: left; }
.cost-table tbody tr:nth-child(odd) { background: var(--overlay-black-light); }
.cost-table tfoot { border-top: 1px solid var(--color-gray-medium); font-weight: bold; }
.breakdown-row { color: var(--color-text-secondary); font-style: italic; }
.breakdown-row th { padding-left: var(--space-lg); font-weight: normal; }
.sort-header { padding: 0; border: 0; color: inherit; background: none; font: inherit; cursor: pointer; white-space: nowrap; }
.sort-header:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.expand-button { padding: 0; border: 0; color: inherit; background: none; font: inherit; text-align: left; cursor: pointer; }
@media (max-width: 1100px) { .report-results { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 767px) { .report-results { grid-template-columns: minmax(0, 1fr); } }
</style>
