import {
  closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync,
  readdirSync, renameSync, unlinkSync,
} from 'node:fs'
import { basename, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { writeAtomic } from './fileTransaction.js'

export const isInternalDataPath = (path) => {
  const first = path.replace(/^(\.\/)+/, '').split('/')[0]
  return first === '.transactions' || first === '.restore'
}

const syncDir = (path) => {
  const fd = openSync(path, 'r')
  try { fsyncSync(fd) } finally { closeSync(fd) }
}

export function createDataRestore(root, options = {}) {
  const workspace = join(root, '.restore')
  const journal = join(workspace, 'active.json')
  const move = options.rename || renameSync
  let blocked = false

  const rename = (from, to) => {
    move(from, to)
    syncDir(root)
    syncDir(workspace)
    syncDir(join(workspace, 'incoming'))
    syncDir(join(workspace, 'previous'))
  }

  const recover = () => {
    if (!existsSync(journal)) {
      if (blocked) throw new Error('Restore recovery requires manual intervention')
      return
    }
    blocked = true
    const data = JSON.parse(readFileSync(journal, 'utf8'))
    const validNames = (entries) => Array.isArray(entries) && entries.every((name) =>
      typeof name === 'string' && name !== '.' && name !== '..' &&
      basename(name) === name && !isInternalDataPath(name))
    if (data.version !== 1 || !validNames(data.oldEntries) || !validNames(data.newEntries)) {
      throw new Error('Invalid restore journal')
    }
    const incoming = join(workspace, 'incoming')
    const previous = join(workspace, 'previous')
    for (const name of data.newEntries) {
      if (!existsSync(join(incoming, name)) && existsSync(join(root, name))) {
        rename(join(root, name), join(incoming, name))
      }
    }
    for (const name of data.oldEntries) {
      if (existsSync(join(previous, name))) rename(join(previous, name), join(root, name))
    }
    unlinkSync(journal)
    syncDir(workspace)
    blocked = false
  }

  const assertAvailable = () => {
    if (blocked || existsSync(journal)) throw new Error('Data restore requires recovery')
  }

  const commit = () => {
    assertAvailable()
    const incoming = join(workspace, 'incoming')
    const previous = join(workspace, 'previous')
    const oldEntries = readdirSync(root).filter((entry) => !isInternalDataPath(entry))
    const newEntries = readdirSync(incoming)
    if (oldEntries.some((name) => lstatSync(join(root, name)).isDirectory() &&
        (!newEntries.includes(name) || !lstatSync(join(incoming, name)).isDirectory()))) {
      throw Object.assign(new Error('Archive is missing a current data directory'), { status: 400 })
    }
    if (existsSync(previous)) {
      renameSync(previous, join(workspace, `backup-${randomUUID()}`))
      syncDir(workspace)
    }
    mkdirSync(previous)
    syncDir(workspace)
    syncDir(root)
    writeAtomic(journal, JSON.stringify({ version: 1, oldEntries, newEntries }))
    blocked = true
    try {
      for (const name of oldEntries) rename(join(root, name), join(previous, name))
      for (const name of newEntries) rename(join(incoming, name), join(root, name))
      unlinkSync(journal)
      syncDir(workspace)
      blocked = false
    } catch (error) {
      try { recover() } catch (recoveryError) {
        throw new AggregateError([error, recoveryError], 'Restore failed and recovery requires intervention')
      }
      throw error
    }
  }

  return { workspace, journal, recover, commit, assertAvailable }
}
