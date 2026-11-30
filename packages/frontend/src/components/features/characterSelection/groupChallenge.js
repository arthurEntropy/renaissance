export function formatChallenge(value) {
    return Math.round(value * 1e10) / 1e10
}

export function groupChallenge(characters) {
    return formatChallenge(characters.reduce((total, character) => total + (character?.challenge ?? 0), 0))
}

export function selectedChallenge(selections, existingIds) {
    return formatChallenge(selections.reduce((total, { character, type, quantity }) => {
        if (type !== 'beast' && existingIds.has(character.id)) return total
        return total + (character.challenge ?? 0) * (type === 'beast' ? quantity : 1)
    }, 0))
}
