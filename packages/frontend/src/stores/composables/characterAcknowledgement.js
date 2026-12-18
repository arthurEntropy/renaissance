export function mergeCharacterAcknowledgement(current, submitted, saved) {
  for (const [key, value] of Object.entries(saved)) {
    if (key === 'revision' || JSON.stringify(current[key]) === JSON.stringify(submitted[key])) {
      if (JSON.stringify(current[key]) !== JSON.stringify(value)) current[key] = value
    }
  }
}
