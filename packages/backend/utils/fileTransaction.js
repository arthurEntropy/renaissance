import {
  closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync,
  renameSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const syncDirectory = (directory) => {
  const fd = openSync(directory, 'r')
  try { fsyncSync(fd) } finally { closeSync(fd) }
}

export const writeAtomic = (path, contents) => {
  const temp = join(dirname(path), `.${randomUUID()}.tmp`)
  try {
    const fd = openSync(temp, 'wx', 0o600)
    try {
      writeFileSync(fd, contents)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(temp, path)
    syncDirectory(dirname(path))
  } finally {
    if (existsSync(temp)) unlinkSync(temp)
  }
}

export function createFileTransaction(root, options = {}) {
  const dataRoot = resolve(root)
  const journalDir = join(dataRoot, '.transactions')
  const journalPath = join(journalDir, 'equipment-transfer.json')
  const write = options.writeAtomic || writeAtomic
  let blocked = false

  const resolveRecordPath = (path) => {
    if (typeof path !== 'string' || isAbsolute(path)) throw new Error('Invalid transaction record path')
    const absolute = resolve(dataRoot, path)
    const rel = relative(dataRoot, absolute)
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || !rel.endsWith('.json') || rel.startsWith('.transactions/')) {
      throw new Error('Invalid transaction record path')
    }
    return absolute
  }

  const recover = () => {
    if (!existsSync(journalPath)) {
      if (blocked) throw new Error('Transaction recovery requires manual intervention')
      return
    }
    blocked = true
    const journal = JSON.parse(readFileSync(journalPath, 'utf8'))
    if (journal.version !== 1 || !Array.isArray(journal.records) || journal.records.length !== 2) {
      throw new Error('Invalid equipment transaction journal')
    }
    for (const record of journal.records) {
      if (typeof record.before !== 'string') throw new Error('Invalid transaction backup')
      JSON.parse(record.before)
      write(resolveRecordPath(record.path), record.before)
    }
    unlinkSync(journalPath)
    syncDirectory(journalDir)
    blocked = false
  }

  const assertAvailable = () => {
    if (blocked || existsSync(journalPath)) {
      throw new Error('Data store unavailable: equipment transaction requires recovery')
    }
  }

  const commit = (records) => {
    assertAvailable()
    if (!Array.isArray(records) || records.length !== 2) throw new Error('Expected two transaction records')
    const entries = records.map(({ path, data }) => {
      const rel = relative(dataRoot, resolve(path))
      const absolute = resolveRecordPath(rel)
      if (!lstatSync(absolute).isFile()) throw new Error('Transaction record is not a regular file')
      const before = readFileSync(absolute, 'utf8')
      JSON.parse(before)
      return { path: rel, before, after: JSON.stringify(data, null, 2) }
    })
    if (entries[0].path === entries[1].path) throw new Error('Transaction records must differ')
    mkdirSync(journalDir, { recursive: true, mode: 0o700 })
    syncDirectory(dataRoot)
    write(journalPath, JSON.stringify({ version: 1, records: entries.map(({ path, before }) => ({ path, before })) }))
    blocked = true
    try {
      for (const entry of entries) write(resolveRecordPath(entry.path), entry.after)
      unlinkSync(journalPath)
      syncDirectory(journalDir)
      blocked = false
    } catch (error) {
      try {
        recover()
      } catch (recoveryError) {
        throw new AggregateError([error, recoveryError], 'Equipment transfer failed and recovery requires intervention')
      }
      throw error
    }
  }

  return { commit, recover, assertAvailable }
}
