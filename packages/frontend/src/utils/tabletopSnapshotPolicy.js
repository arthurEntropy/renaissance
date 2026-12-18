export function tabletopSnapshotAction(revision, currentRevision, hasDraft) {
  if (!Number.isSafeInteger(revision) || revision < 0 || revision < currentRevision) return 'ignore'
  if (hasDraft) return revision > currentRevision ? 'conflict' : 'roll-log-only'
  return 'apply'
}
