import { computed, ref } from 'vue'
import { RollTypes } from '@/constants/rollTypes'
import { useCardPreview } from '@/composables/useCardPreview'
import { useAbilitiesStore } from '@/stores/abilitiesStore'
import { useEquipmentStore } from '@/stores/equipmentStore'
import { useCharactersStore } from '@/stores/charactersStore'
import { useAuthStore } from '@/stores/authStore'
import { useCampaignStore } from '@/stores/campaignStore'
import { useRollsStore } from '@/stores/rollsStore'
import { SKILLS } from '@shared/constants/characterConstants'
import { findSkillById } from '@/utils/characterKeyUtils'
import SkillCheckService from '@/services/rolls/skillCheckService'
import DamageRollService from '@/services/rolls/damageRollService'
import CustomRollService from '@/services/rolls/customRollService'
import InitiativeRollService from '@/services/rolls/initiativeRollService'
import InjuryRollService from '@/services/rolls/injuryRollService'
import { EMOJI } from '@shared/constants/dice'

export function useTabletopChatlogActions() {
    const { showAbilityPreview, showEquipmentPreview, scheduleHide } = useCardPreview()
    const abilitiesStore = useAbilitiesStore()
    const equipmentStore = useEquipmentStore()
    const charactersStore = useCharactersStore()
    const authStore = useAuthStore()
    const campaignStore = useCampaignStore()
    const rollsStore = useRollsStore()
    const successHover = ref(null)
    const isCurrentUserGM = computed(() => campaignStore.isGMInActiveCampaign)

    function resolveCharacterById(id) {
        if (!id) return null
        return charactersStore.getById(id)
            ?? campaignStore.campaignCharacters.find((character) => character.id === id)
            ?? null
    }

    function canRerollEntry(entry) {
        if (entry.type === RollTypes.ENGAGEMENT || entry.type === RollTypes.CHAT_LINK) return false
        if (campaignStore.isGMInActiveCampaign) return true
        const userId = authStore.user?.uid
        if (!userId || !entry.characterId) return false
        return resolveCharacterById(entry.characterId)?.ownerId === userId
    }

    function handleRerollEntry(entry) {
        const character = resolveCharacterById(entry.characterId)
        if (!character) return

        let rollResult = null
        if (entry.type === RollTypes.SKILL_CHECK) {
            const skillConstant = Object.values(SKILLS).find((skill) => skill.label === entry.skillName)
            if (!skillConstant) return
            const skill = findSkillById(character.skills, skillConstant.key)
            if (!skill) return
            rollResult = SkillCheckService.makeSkillCheck(skill, character, entry.difficulty ?? null)
        } else if (entry.type === RollTypes.DAMAGE) {
            const dicePool = (entry.diceResults || []).map((die) => ({ dieSize: die.dieSize }))
            if (!dicePool.length) return
            rollResult = DamageRollService.makeDamageRoll(dicePool, entry.modifier ?? 0, character, {
                rollName: entry.skillName || 'Damage Roll',
                baseSkillName: entry.skillName || 'Damage Roll',
                sourceName: entry.sourceName ?? null,
                modifierLabel: entry.modifierLabel ?? 'Modifier',
            })
        } else if (entry.type === RollTypes.CUSTOM_ROLL) {
            const dicePool = (entry.diceResults || []).map((die) => ({ dieSize: die.dieSize }))
            if (!dicePool.length) return
            rollResult = CustomRollService.makeCustomRoll(dicePool, entry.modifier ?? 0, character)
        } else if (entry.type === RollTypes.INITIATIVE) {
            rollResult = InitiativeRollService.makeInitiativeRoll(character)
        } else if (entry.type === RollTypes.INJURY) {
            rollResult = InjuryRollService.makeInjuryRoll(character)
        }

        if (rollResult) rollsStore.setRollForCharacter(rollResult, character.id)
    }

    function handleSourceHoverEnter(entry, event) {
        if (!entry.sourceName) return
        const element = event.currentTarget
        const character = entry.characterId ? charactersStore.getById(entry.characterId) : null
        const ability = abilitiesStore.abilities?.find((item) => item.name === entry.sourceName)
        if (ability) {
            showAbilityPreview(ability, element, undefined, character, true)
            return
        }

        let equipment = null
        if (character?.equipment?.length) {
            const entryEquipment = character.equipment.find((item) =>
                equipmentStore.getById(item.id)?.name === entry.sourceName
            )
            if (entryEquipment) equipment = equipmentStore.getById(entryEquipment.id)
        }
        if (!equipment) {
            equipment = equipmentStore.equipment?.find((item) => item.name === entry.sourceName)
        }
        if (equipment) showEquipmentPreview(equipment, element, character, true)
    }

    function handleSourceHoverLeave() {
        scheduleHide()
    }

    function onDieEnter(entry, die, event) {
        if (die.emoji !== EMOJI.SUCCESS || die.isDropped) return
        const successCount = (entry.diceResults ?? []).filter(
            (result) => result.emoji === EMOJI.SUCCESS && !result.isDropped
        ).length
        successHover.value = {
            successCount,
            pointer: { x: event.clientX, y: event.clientY },
            character: resolveCharacterById(entry.characterId),
        }
    }

    return {
        successHover,
        isCurrentUserGM,
        resolveCharacterById,
        canRerollEntry,
        handleRerollEntry,
        handleSourceHoverEnter,
        handleSourceHoverLeave,
        onDieEnter,
    }
}
