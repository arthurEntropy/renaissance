<template>
    <div class="chatlog-entry" @mouseenter="emit('hover')" @mouseleave="emit('leave')">
        <div class="entry-portrait-wrap">
            <img v-if="portraitUrl" :src="portraitUrl" :alt="entry.characterName" class="entry-portrait"
                loading="lazy" decoding="async" />
            <span v-else class="entry-portrait entry-portrait--initials"
                :style="{ color: tokenBorderColor(entry) }">
                {{ initials(entry.characterName) }}
            </span>
            <button v-if="showReroll" type="button" class="entry-reroll-button" @click.stop="emit('reroll')">
                Reroll
            </button>
        </div>

        <div v-if="entry.type === RollTypes.ENGAGEMENT && entry.combined" class="entry-body">
            <div class="entry-header-line">
                <span class="entry-name" :style="{ color: engagementCharColor(entry, true) }">{{ entry.characterName
                }}</span><span class="entry-title"> vs </span><span class="entry-name"
                    :style="{ color: engagementCharColor(entry, false) }">{{ entry.opponentName }}</span><span
                    class="entry-title">:</span>
            </div>
            <div class="entry-dice-row entry-dice-row--engagement">
                <span class="entry-total" :style="{ color: engagementCharColor(entry, true) }">{{ entry.userWins }}</span>
                <span class="entry-total entry-engagement-dash">–</span>
                <span class="entry-total" :style="{ color: engagementCharColor(entry, false) }">{{ entry.opponentWins
                }}</span>
                <EyeSlashIcon v-if="isCurrentUserGM && isEntryHiddenFromPlayers(entry)" class="entry-hidden-icon" />
            </div>
        </div>

        <div v-else class="entry-body">
            <div class="entry-header-line">
                <span class="entry-name" :style="{ color: tokenBorderColor(entry) }">{{ entry.characterName }}</span><span
                    class="entry-title"> {{ rollTitleBase(entry) }}</span><span
                    v-if="entry.sourceName && entry.type !== RollTypes.CHAT_LINK" class="entry-source"
                    @mouseenter="emit('source-hover-enter', $event)"
                    @mouseleave="emit('source-hover-leave')"> ({{ entry.sourceName }})</span><span class="entry-title">:</span>
            </div>
            <div v-if="entry.type === RollTypes.CHAT_LINK && entry.sourceName" class="entry-chat-link-name"
                @mouseenter="emit('source-hover-enter', $event)" @mouseleave="emit('source-hover-leave')">
                {{ entry.sourceName }}
            </div>
            <div v-if="entry.type !== RollTypes.CHAT_LINK" class="entry-dice-row-wrap">
                <div class="entry-dice-row">
                    <div class="entry-dice-icons">
                        <span v-for="(die, i) in entry.diceResults" :key="i" class="entry-die" :class="dieClass(die)"
                            @mouseenter="emit('die-enter', die, $event)" @mouseleave="emit('die-leave')">
                            <i :class="die.cssClass" />
                            <span v-if="die.emoji && die.emoji !== ''" class="entry-die-emoji">{{ die.emoji }}</span>
                        </span>
                    </div>
                    <span
                        v-if="(entry.type === RollTypes.DAMAGE || entry.type === RollTypes.INITIATIVE || entry.type === RollTypes.CUSTOM_ROLL) && entry.modifier !== 0 && entry.diceTotal != null"
                        class="entry-modifier-note">{{ entry.modifier >= 0 ? '+' : '' }}{{ entry.modifier }}{{
                            entry.modifierLabel ? ` (${entry.modifierLabel})` : '' }}</span>
                    <span class="entry-total" :class="outcomeClass(entry)">{{ rollTotal(entry) }}</span>
                    <EyeSlashIcon v-if="isCurrentUserGM && isEntryHiddenFromPlayers(entry)" class="entry-hidden-icon" />
                </div>
            </div>
            <div v-if="entry.footer && entry.type !== RollTypes.DAMAGE && entry.type !== RollTypes.INITIATIVE && entry.type !== RollTypes.CUSTOM_ROLL"
                class="entry-footer">{{ entry.footer }}</div>
        </div>
    </div>
</template>

<script setup>
import { EyeSlashIcon } from '@heroicons/vue/24/outline'
import { RollTypes } from '@/constants/rollTypes'
import { EngagementResultTypes } from '@/constants/engagementResultTypes'
import { SPECIAL_ROLLS, EMOJI } from '@shared/constants/dice'

defineProps({
    entry: { type: Object, required: true },
    portraitUrl: { type: String, default: null },
    isCurrentUserGM: { type: Boolean, default: false },
    showReroll: { type: Boolean, default: false },
})

const emit = defineEmits([
    'hover',
    'leave',
    'reroll',
    'source-hover-enter',
    'source-hover-leave',
    'die-enter',
    'die-leave',
])

function isEntryHiddenFromPlayers(entry) {
    return entry.wasTokenVisible === false
}

function tokenBorderColor(entry) {
    if (entry.isBeast) return 'var(--color-token-border-beast)'
    if (entry.isNpc) return 'var(--color-token-border-npc)'
    return 'var(--color-token-border-pc)'
}

function initials(name) {
    return (name || '?')
        .split(' ')
        .slice(0, 2)
        .map((word) => word[0]?.toUpperCase() ?? '')
        .join('')
}

function rollTitleBase(entry) {
    switch (entry.type) {
        case RollTypes.ENGAGEMENT:
            return `vs ${entry.opponentName || '?'}`
        case RollTypes.INITIATIVE:
            return 'rolled Initiative'
        case RollTypes.INJURY:
            return 'rolled Injury'
        case RollTypes.CUSTOM_ROLL:
            return 'rolled'
        case RollTypes.DAMAGE:
            return 'rolled damage'
        case RollTypes.CHAT_LINK:
            return 'shared'
        default: {
            const favored = entry.favoredStatus ? `, ${entry.favoredStatus}` : ''
            return `rolled ${entry.skillName || '?'}${favored}`
        }
    }
}

function rollTotal(entry) {
    if (entry.type === RollTypes.ENGAGEMENT) {
        return `${entry.userWins ?? 0} – ${entry.opponentWins ?? 0}`
    }
    if (entry.type === RollTypes.INJURY) {
        const value = entry.diceTotal != null ? String(entry.diceTotal) : '—'
        if (entry.diceTotal === SPECIAL_ROLLS.SOL) return `${value} ${EMOJI.SOL}`
        if (entry.diceTotal === SPECIAL_ROLLS.MORTE) return `${value} ${EMOJI.MORTE}`
        return value
    }
    if (entry.total == null) return '—'
    if (entry.type !== RollTypes.DAMAGE && entry.type !== RollTypes.INITIATIVE &&
        entry.type !== RollTypes.CUSTOM_ROLL && entry.modifier && entry.modifier !== 0 &&
        entry.diceTotal != null) {
        const sign = entry.modifier >= 0 ? '+' : ''
        return `${entry.total} (${entry.diceTotal}${sign}${entry.modifier})`
    }
    if (entry.difficulty != null) return `${entry.total} / ${entry.difficulty}`
    return String(entry.total)
}

function outcomeClass(entry) {
    if (entry.type === RollTypes.ENGAGEMENT) {
        if (entry.result === EngagementResultTypes.WIN) return 'outcome--success'
        if (entry.result === EngagementResultTypes.LOSS) return 'outcome--failure'
        return 'outcome--draw'
    }
    if (entry.difficulty != null) {
        if (entry.success === true) return 'outcome--success'
        if (entry.success === false) return 'outcome--failure'
    }
    return ''
}

function engagementCharColor(entry, isFirst) {
    if (entry.result === EngagementResultTypes.DRAW) return 'var(--color-primary)'
    const firstWon = entry.result === EngagementResultTypes.WIN
    if (isFirst) return firstWon ? 'var(--color-success)' : 'var(--color-danger)'
    return firstWon ? 'var(--color-danger)' : 'var(--color-success)'
}

function dieClass(die) {
    return {
        'entry-die--dropped': die.isDropped,
        'entry-die--max': die.rolledMaxValue,
    }
}
</script>

<style scoped>
.chatlog-entry {
    display: flex;
    gap: var(--space-xs);
    align-items: flex-start;
    padding: var(--space-md) 0 var(--space-xs) 0;
    border-top: 1px solid var(--overlay-white-heavy);
}

.entry-portrait-wrap {
    position: relative;
    flex-shrink: 0;
    width: 50px;
    height: 50px;
    margin-right: var(--space-xs);
    border-radius: var(--radius-5);
    overflow: hidden;
    background: var(--overlay-black-heavy);
}

.entry-portrait {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
}

.entry-portrait--initials {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--font-size-12);
    font-weight: var(--font-weight-bold);
    background: var(--overlay-black-heavy);
}

.entry-body {
    flex: 1;
    min-width: 0;
}

.entry-header-line {
    display: block;
    margin-bottom: 2px;
    line-height: 1.4;
}

.entry-name {
    display: inline;
    font-size: var(--font-size-12);
    font-weight: var(--font-weight-bold);
    line-height: 1.4;
    padding-right: 2px;
}

.entry-title {
    display: inline;
    font-size: var(--font-size-11);
    color: var(--color-text-secondary);
    line-height: 1.4;
}

.entry-dice-row-wrap {
    position: relative;
}

.entry-dice-row {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
    align-items: center;
    font-size: calc(var(--font-size-14) * 2);
    font-family: var(--font-family-dice);
}

.entry-dice-icons {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
    align-items: center;
}

.entry-reroll-button {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    background: var(--overlay-black-heavy);
    border: 1px solid var(--color-gray-medium);
    border-radius: var(--radius-5);
    color: var(--color-text-primary);
    font-size: var(--font-size-12);
    font-family: var(--font-family-primary);
    cursor: pointer;
    transition: background var(--transition-fast), border-color var(--transition-fast);
    z-index: var(--z-raised);
}

.entry-reroll-button:hover {
    background: var(--color-bg-secondary);
    border-color: var(--color-text-secondary);
}

.entry-die {
    position: relative;
    line-height: 1;
}

.entry-die--dropped {
    opacity: 0.4;
}

.entry-die--max {
    color: var(--color-accent-gold);
    text-shadow: var(--glow-gold-sm);
}

.entry-die-emoji {
    font-family: initial;
    position: absolute;
    bottom: -2px;
    right: -4px;
    font-size: 16px;
    line-height: 1;
}

.entry-total {
    font-family: var(--font-family-primary);
    font-size: calc(var(--font-size-12) * 2);
    font-weight: var(--font-weight-bold);
    margin-left: var(--space-md);
    color: var(--color-text-primary);
}

.entry-footer {
    font-size: var(--font-size-11);
    color: var(--color-text-secondary);
    font-style: italic;
}

.entry-chat-link-name {
    font-family: var(--font-family-primary);
    font-size: var(--font-size-18);
    font-weight: var(--font-weight-bold);
    color: var(--color-accent-cyan);
    margin-top: 2px;
}

.entry-modifier-note {
    font-family: var(--font-family-primary);
    font-size: var(--font-size-11);
    font-style: italic;
    color: var(--color-text-secondary);
    line-height: 1;
}

.entry-dice-row--engagement {
    font-family: var(--font-family-primary);
    font-size: var(--font-size-20);
    gap: var(--space-xs);
}

.entry-engagement-dash {
    color: var(--color-text-secondary) !important;
    font-weight: var(--font-weight-normal) !important;
}

.outcome--success {
    color: var(--color-success);
}

.outcome--failure {
    color: var(--color-danger);
}

.outcome--draw {
    color: var(--color-warning);
}

.entry-source {
    font-size: var(--font-size-12);
    color: var(--color-accent-cyan);
    cursor: pointer;
}

.entry-hidden-icon {
    width: 14px;
    height: 14px;
    color: var(--color-danger);
    flex-shrink: 0;
    margin-left: var(--space-xs);
    align-self: center;
}

.chatlog-entry-enter-active {
    transition: transform 200ms cubic-bezier(0.4, 0, 0.2, 1), opacity 200ms ease;
}

.chatlog-entry-enter-from {
    transform: translateY(12px);
    opacity: 0;
}
</style>
