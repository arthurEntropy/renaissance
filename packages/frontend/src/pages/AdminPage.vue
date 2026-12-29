<template>
    <AdminToolsLayout :names="toolNames">
        <template #PersonalSettings>
            <CollapsibleAdminSection title="Personal Settings"><UserSettings /></CollapsibleAdminSection>
        </template>
        <template #CardPrinting><CardPrintSettingsPanel /></template>

        <template #UserManagement><UserManager /></template>

        <template #DataCleanup><AdminCleanupPanel section="cleanup" /></template>
        <template #DataSync><AdminCleanupPanel section="sync" /></template>
        <template #DataViewer><CollapsibleAdminSection title="Data Viewer"><DataViewer /></CollapsibleAdminSection></template>

        <template #Expansions>
        <AdminListManager title="Expansions" item-name="Expansion" :store="expansionsStore"
            :default-item="{ name: '', logoUrl: '', isAdminVisible: true, isPublic: false, index: 0 }">
            <template #fields="{ item, update }">
                <div class="expansion-admin-fields">
                    <div class="expansion-top-row">
                        <input v-model="item.name" @blur="update" class="name-input" placeholder="Expansion Name" />
                        <ImageUrlUpload @uploaded="item.logoUrl = $event; update()">
                            <input v-model="item.logoUrl" @blur="update" class="logo-input" placeholder="Logo URL" />
                        </ImageUrlUpload>
                        <img v-if="item.logoUrl" :src="previewUrl(item.logoUrl)" class="logo-preview" alt="Logo preview" loading="lazy" decoding="async" />
                    </div>
                    <div class="expansion-visibility-row">
                        <label class="checkbox-label">
                            <input type="checkbox" v-model="item.isAdminVisible" @change="update" />
                            Admin visible
                        </label>
                        <label class="checkbox-label">
                            <input type="checkbox" v-model="item.isPublic" @change="update" />
                            Public
                        </label>
                    </div>
                </div>
            </template>
        </AdminListManager>
        </template>

        <template #EquipmentTypes>
        <AdminListManager title="Equipment Types" item-name="Type" :store="equipmentTypesStore"
            :default-item="{ name: '', description: '', index: 0 }">
            <template #fields="{ item, update }">
                <input v-model="item.name" @blur="update" class="field-input" placeholder="Type Name" />
                <input v-model="item.description" @blur="update" class="field-input flex-1" placeholder="Description" />
            </template>
        </AdminListManager>
        </template>

        <template #EquipmentSubtypes>
        <AdminListManager title="Equipment Subtypes" item-name="Subtype" :store="equipmentSubtypesStore"
            :group-by-store="equipmentTypesStore" group-by-key="parentTypeId"
            :default-item="{ name: '', description: '', parentTypeId: null, index: 0 }">
            <template #fields="{ item, update }">
                <input v-model="item.name" @blur="update" class="field-input" placeholder="Subtype Name" />
                <input v-model="item.description" @blur="update" class="field-input flex-1" placeholder="Description" />
            </template>
        </AdminListManager>
        </template>

        <template #EquipmentGrades>
        <AdminListManager title="Equipment Grades" item-name="Grade" :store="equipmentGradesStore"
            :default-item="{ name: '', description: '', index: 0 }">
            <template #fields="{ item, update }">
                <input v-model="item.name" @blur="update" class="field-input" placeholder="Grade Name" />
                <input v-model="item.description" @blur="update" class="field-input flex-1" placeholder="Description" />
            </template>
        </AdminListManager>
        </template>

        <template #EquipmentRanges>
        <AdminListManager title="Equipment Ranges" item-name="Range" :store="equipmentRangesStore"
            :default-item="{ name: '', description: '', index: 0 }">
            <template #fields="{ item, update }">
                <input v-model="item.name" @blur="update" class="field-input" placeholder="Range Name" />
                <input v-model="item.description" @blur="update" class="field-input flex-1" placeholder="Distance" />
            </template>
        </AdminListManager>
        </template>

        <template #EngagementSuccesses>
        <AdminListManager title="Engagement Successes" item-name="Success" :store="engagementSuccessesStore"
            :default-item="{ name: '', description: '', index: 0 }">
            <template #fields="{ item, update }">
                <input v-model="item.name" @blur="update" class="field-input" placeholder="Success Name" />
                <input v-model="item.description" @blur="update" class="field-input flex-1" placeholder="Description" />
            </template>
        </AdminListManager>
        </template>

        <template #SkillCheckSuccesses>
        <AdminListManager title="Skill Check Successes" item-name="Success" :store="skillCheckSuccessesStore"
            :default-item="{ name: '', description: '', index: 0 }">
            <template #fields="{ item, update }">
                <input v-model="item.name" @blur="update" class="field-input" placeholder="Success Name" />
                <input v-model="item.description" @blur="update" class="field-input flex-1" placeholder="Description" />
            </template>
        </AdminListManager>
        </template>

        <template #BeastTypes>
        <AdminListManager title="Beast Types" item-name="Beast Type" :store="beastTypesStore"
            :default-item="{ name: '', description: '', artUrl: '', index: 0 }">
            <template #fields="{ item, update }">
                <div class="beast-type-admin-fields">
                    <div class="beast-type-top-row">
                        <input v-model="item.name" @blur="update" class="field-input" placeholder="Type Name" />
                        <input v-model="item.description" @blur="update" class="field-input flex-1"
                            placeholder="Description" />
                    </div>
                    <div class="biome-art-row">
                        <ImageUrlUpload @uploaded="item.artUrl = $event; update()">
                            <input v-model="item.artUrl" @blur="update" class="url-input" placeholder="Art URL" />
                        </ImageUrlUpload>
                        <img v-if="item.artUrl" :src="previewUrl(item.artUrl)" class="biome-art-preview"
                            alt="Beast type art preview" loading="lazy" decoding="async" />
                    </div>
                </div>
            </template>
        </AdminListManager>
        </template>

        <template #Biomes>
        <AdminListManager title="Biomes" item-name="Biome" :store="biomesStore"
            :default-item="{ name: '', description: '', artUrl: '', tags: [], index: 0 }">
            <template #fields="{ item, update }">
                <div class="biome-admin-fields">
                    <input v-model="item.name" @blur="update" class="field-input" placeholder="Name" />
                    <input v-model="item.description" @blur="update" class="field-input" placeholder="Description" />
                    <div class="biome-art-row">
                        <ImageUrlUpload @uploaded="item.artUrl = $event; update()">
                            <input v-model="item.artUrl" @blur="update" class="url-input" placeholder="Art URL" />
                        </ImageUrlUpload>
                        <img v-if="item.artUrl" :src="previewUrl(item.artUrl)" class="biome-art-preview" alt="Biome art preview" loading="lazy" decoding="async" />
                    </div>
                    <BiomeTagsCyclePicker :augment-tags="item.tags" :inhibit-tags="[]"
                        @update:augment-tags="(tags) => { item.tags = tags; update() }" />
                </div>
            </template>
        </AdminListManager>
        </template>

        <template #AbilitySchools>
        <AdminListManager title="Ability Schools" item-name="School" :store="abilitySchoolsStore"
            :group-by-store="mestriereGroupStore" group-by-key="sourceId"
            :default-item="{ name: '', description: '', color: '', sourceId: null, index: 0 }">
            <template #fields="{ item, update }">
                <input v-model="item.name" @blur="update" class="field-input" placeholder="School Name" />
                <input v-model="item.description" @blur="update" class="field-input flex-1" placeholder="Description" />
                <input type="color" v-model="item.color" @change="update" class="school-color-input"
                    title="Badge color" />
            </template>
        </AdminListManager>
        </template>

        <template #Keeping>
        <AdminListManager title="Keeping" item-name="Keeping" :store="keepingStore"
            :default-item="{ name: '', description: '', cost: 0, imageUrl: '', gratuiti: '', isEquipmentOnly: false, index: 0 }">
            <template #fields="{ item, update }">
                <div class="keeping-admin-fields">
                    <div class="keeping-top-row">
                        <input v-model="item.name" @blur="update" class="field-input" placeholder="Keeping Name" />
                        <input v-model.number="item.cost" @blur="update" type="number" min="0"
                            class="field-input cost-input" placeholder="Cost" />
                        <ImageUrlUpload @uploaded="item.imageUrl = $event; update()">
                            <input v-model="item.imageUrl" @blur="update" class="field-input flex-1"
                                placeholder="Image URL" />
                        </ImageUrlUpload>
                        <img v-if="item.imageUrl" :src="previewUrl(item.imageUrl)" class="keeping-art-preview"
                            alt="Keeping image preview" loading="lazy" decoding="async" />
                    </div>
                    <textarea v-model="item.description" @blur="update" class="field-input" placeholder="Description" />
                    <textarea v-model="item.gratuiti" @blur="update" class="field-input gratuiti-input"
                        placeholder="Gratuiti" rows="2" />
                    <label class="checkbox-label">
                        <input type="checkbox" v-model="item.isEquipmentOnly" @change="update" />
                        Equipment only (rarity tier, not a character keeping level)
                    </label>
                </div>
            </template>
        </AdminListManager>
        </template>

        <template #ArtPlaceholders>
        <AdminListManager title="Art Placeholders" item-name="Placeholder" :store="artPlaceholdersStore"
            :delete-confirm-message="() => 'Delete this placeholder image?'" :default-item="{ url: '', index: 0 }">
            <template #fields="{ item, update }">
                <div class="placeholder-admin-fields">
                    <ImageUrlUpload @uploaded="item.url = $event; update()">
                        <input v-model="item.url" @blur="update" class="field-input flex-1" placeholder="Image URL" />
                    </ImageUrlUpload>
                    <img v-if="item.url" :src="previewUrl(item.url)" class="placeholder-preview" alt="Placeholder preview" loading="lazy" decoding="async" />
                </div>
            </template>
        </AdminListManager>
        </template>

        <template #BackgroundImages>
        <AdminListManager title="Background Images" item-name="Background Image" :store="backgroundImagesStore"
            :delete-confirm-message="() => 'Delete this background image?'" :default-item="{ imageUrl: '', index: 0 }">
            <template #fields="{ item, update }">
                <div class="placeholder-admin-fields">
                    <ImageUrlUpload @uploaded="item.imageUrl = $event; update()">
                        <input v-model="item.imageUrl" @blur="update" class="field-input flex-1" placeholder="Image URL" />
                    </ImageUrlUpload>
                    <img v-if="item.imageUrl" :src="previewUrl(item.imageUrl)" class="placeholder-preview" alt="Background preview" loading="lazy" decoding="async" />
                </div>
            </template>
        </AdminListManager>
        </template>

        <template #BeastItemThemes>
        <AdminListManager title="Beast Item Themes" item-name="Beast Item Theme" :store="beastItemThemesStore"
            :default-item="{ name: '', cardBackgroundImage: '', index: 0 }">
            <template #fields="{ item, update }">
                <div class="biome-admin-fields">
                    <input v-model="item.name" @blur="update" class="field-input" placeholder="Name" />
                    <div class="biome-art-row">
                        <ImageUrlUpload @uploaded="item.cardBackgroundImage = $event; update()">
                            <input v-model="item.cardBackgroundImage" @blur="update" class="url-input"
                                placeholder="Card Background Image URL" />
                        </ImageUrlUpload>
                        <img v-if="item.cardBackgroundImage" :src="previewUrl(item.cardBackgroundImage)" class="biome-art-preview"
                            alt="Card background preview" loading="lazy" decoding="async" />
                    </div>
                </div>
            </template>
        </AdminListManager>
        </template>

        <template #Reporting><AdminReportingPanel /></template>
    </AdminToolsLayout>
</template>

<script setup>
import { getOptimizedImageUrl } from '@/utils/imageOptimization'
import { MIDJOURNEY_IMAGE_CONTEXTS } from '@shared/constants/artConstants.js'
import AdminToolsLayout from '@/components/features/admin/AdminToolsLayout.vue'
import CollapsibleAdminSection from '@/components/features/admin/CollapsibleAdminSection.vue'
import DataViewer from '@/components/features/admin/DataViewer.vue'
import ImageUrlUpload from '@/components/ui/forms/ImageUrlUpload.vue'
import AdminListManager from '@/components/features/admin/AdminListManager.vue'
import AdminCleanupPanel from '@/components/features/admin/AdminCleanupPanel.vue'
import AdminReportingPanel from '@/components/features/admin/AdminReportingPanel.vue'
import UserManager from '@/components/features/admin/UserManager.vue'
import UserSettings from '@/components/features/admin/UserSettings.vue'
import CardPrintSettingsPanel from '@/components/features/admin/CardPrintSettingsPanel.vue'
import { useExpansionsStore } from '@/stores/expansionsStore'
import { useEquipmentTypesStore } from '@/stores/equipmentTypesStore'
import { useEquipmentSubtypesStore } from '@/stores/equipmentSubtypesStore'
import { useEquipmentGradesStore } from '@/stores/equipmentGradesStore'
import { useEquipmentRangesStore } from '@/stores/equipmentRangesStore'
import { useEngagementSuccessesStore } from '@/stores/engagementSuccessesStore'
import { useSkillCheckSuccessesStore } from '@/stores/skillCheckSuccessesStore'
import { useBiomesStore } from '@/stores/biomesStore'
import { useBeastTypesStore } from '@/stores/beastTypesStore'
import { useBeastItemThemesStore } from '@/stores/beastItemThemesStore'
import { useAbilitySchoolsStore } from '@/stores/abilitySchoolsStore'
import { useConceptsStore } from '@/stores/conceptsStore'
import { useKeepingStore } from '@/stores/keepingStore'
import { useArtPlaceholdersStore } from '@/stores/artPlaceholdersStore'
import { useBackgroundImagesStore } from '@/stores/backgroundImagesStore'
import { computed } from 'vue'
import BiomeTagsCyclePicker from '@/components/ui/biome/BiomeTagsCyclePicker.vue'

const previewUrl = (url) => getOptimizedImageUrl(url, MIDJOURNEY_IMAGE_CONTEXTS.SMALL)

const toolNames = [
    'Ability Schools', 'Art Placeholders', 'Background Images', 'Beast Item Themes', 'Beast Types', 'Biomes',
    'Data Cleanup', 'Data Sync', 'Data Viewer', 'Engagement Successes', 'Equipment Grades',
    'Equipment Ranges', 'Equipment Subtypes', 'Equipment Types', 'Expansions', 'Keeping',
    'Card Printing', 'Personal Settings', 'Reporting', 'Skill Check Successes', 'User Management'
]

const expansionsStore = useExpansionsStore()
const equipmentTypesStore = useEquipmentTypesStore()
const equipmentSubtypesStore = useEquipmentSubtypesStore()
const equipmentGradesStore = useEquipmentGradesStore()
const equipmentRangesStore = useEquipmentRangesStore()
const engagementSuccessesStore = useEngagementSuccessesStore()
const skillCheckSuccessesStore = useSkillCheckSuccessesStore()
const biomesStore = useBiomesStore()
const beastTypesStore = useBeastTypesStore()
const beastItemThemesStore = useBeastItemThemesStore()
const abilitySchoolsStore = useAbilitySchoolsStore()
const conceptsStore = useConceptsStore()
const keepingStore = useKeepingStore()
const artPlaceholdersStore = useArtPlaceholdersStore()
const backgroundImagesStore = useBackgroundImagesStore()

// Group ability schools by mestiere; expose as a store-shaped object for AdminListManager.
// computed() is required so that changes to conceptsStore.mestieri propagate reactively as a prop.
const mestriereGroupStore = computed(() => ({
    items: conceptsStore.mestieri,
    fetch: conceptsStore.fetch,
}))
</script>

<style scoped>
.expansion-admin-fields {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
    flex: 1;
    min-width: 0;
}

.expansion-top-row {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
}

.expansion-visibility-row {
    display: flex;
    align-items: center;
    gap: var(--space-md);
}

.biome-admin-fields {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
    flex: 1;
    min-width: 0;
}

.biome-admin-fields .field-input,
.biome-admin-fields .url-input {
    width: 100%;
    min-width: 0;
}

.biome-art-row {
    display: flex;
    align-items: center;
    gap: 1rem;
}

.biome-art-preview {
    width: 180px;
    height: 90px;
    object-fit: cover;
    border-radius: var(--radius-5);
    border: 1px solid var(--color-gray-medium);
    flex-shrink: 0;
}

.school-color-input {
    width: 36px;
    height: 28px;
    padding: 2px;
    border: 1px solid var(--color-gray-medium);
    border-radius: var(--radius-5);
    background: none;
    cursor: pointer;
    flex-shrink: 0;
}

.keeping-admin-fields {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
    flex: 1;
    min-width: 0;
}

.keeping-admin-fields .field-input {
    width: 100%;
    min-width: 0;
}

.keeping-top-row {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
}

.keeping-top-row .field-input {
    width: auto;
}

.keeping-art-preview {
    width: 80px;
    height: 50px;
    object-fit: cover;
    border-radius: var(--radius-5);
    border: 1px solid var(--color-gray-medium);
    flex-shrink: 0;
}

.cost-input {
    max-width: 70px;
}

.gratuiti-input {
    resize: vertical;
}

.placeholder-admin-fields {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    flex: 1;
    min-width: 0;
}

.placeholder-preview {
    width: 80px;
    height: 50px;
    object-fit: cover;
    border-radius: var(--radius-5);
    border: 1px solid var(--color-gray-medium);
    flex-shrink: 0;
}

.beast-type-admin-fields {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
    flex: 1;
    min-width: 0;
}

.beast-type-top-row {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
}

@media (max-width: 899px) {
    .expansion-top-row, .keeping-top-row, .beast-type-top-row, .biome-art-row {
        flex-wrap: wrap;
    }
    .biome-art-preview { max-width: 100%; }
}
</style>