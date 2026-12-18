import { readdir, lstat, readFile, writeFile, unlink } from 'fs/promises'
import { constants } from 'fs'
import { resolve, relative, sep, basename } from 'path'
import { createHash } from 'crypto'
import { TextDecoder } from 'util'
import { isInternalDataPath } from './dataRestore.js'

const decoder = new TextDecoder('utf-8', { fatal: true })

function error(message, status = 400) {
  return Object.assign(new Error(message), { status })
}

function version(contents) {
  return createHash('sha256').update(contents).digest('hex')
}

export function createAdminFileService(root) {
  const base = resolve(root)

  async function safePath(path, allowMissingFile = false) {
    if (typeof path !== 'string' || !path || isInternalDataPath(path) || path.includes('\\') || path.includes('\0') ||
        path.split('/').some(part => !part || part === '.' || part === '..')) {
      throw error('Invalid file path')
    }
    const target = resolve(base, path)
    if (relative(base, target).startsWith(`..${sep}`) || relative(base, target) === '..') {
      throw error('Invalid file path')
    }
    let current = base
    const parts = path.split('/')
    for (let i = 0; i < parts.length; i++) {
      current = resolve(current, parts[i])
      try {
        const info = await lstat(current)
        if (info.isSymbolicLink()) throw error('Symbolic links are not supported')
        if (i < parts.length - 1 && !info.isDirectory()) throw error('Invalid directory')
        if (i === parts.length - 1 && !info.isFile()) throw error('Not a regular file')
      } catch (err) {
        if (err.code === 'ENOENT' && allowMissingFile && i === parts.length - 1) return target
        if (err.code === 'ENOENT') throw error('File or directory not found', 404)
        throw err
      }
    }
    return target
  }

  async function read(path) {
    const target = await safePath(path)
    const contents = await readFile(target, { flag: constants.O_RDONLY | constants.O_NOFOLLOW })
    let text
    try {
      text = decoder.decode(contents)
      if (text.includes('\0')) throw new Error('Binary file')
    } catch {
      return { path, content: null, editable: false, version: version(contents) }
    }
    return { path, content: text, editable: true, version: version(contents) }
  }

  async function list(query = '', contentQuery = '') {
    if (typeof query !== 'string' || typeof contentQuery !== 'string') throw error('Invalid search')
    const filename = query.toLowerCase()
    const keyword = contentQuery.toLowerCase()
    const files = []
    async function walk(directory, prefix = '') {
      const entries = await readdir(directory, { withFileTypes: true })
      for (const entry of entries) {
        const path = prefix ? `${prefix}/${entry.name}` : entry.name
        if (isInternalDataPath(path)) continue
        if (entry.isDirectory()) await walk(resolve(directory, entry.name), path)
        else if (entry.isFile() && basename(path).toLowerCase().includes(filename)) {
          if (keyword) {
            const file = await read(path)
            if (!file.editable || !file.content.toLowerCase().includes(keyword)) continue
          }
          files.push(path)
        }
      }
    }
    await walk(base)
    return files.sort((a, b) => a.localeCompare(b))
  }

  async function save(path, content, expectedVersion, create = false) {
    if (typeof content !== 'string') throw error('Content must be text')
    if (path?.toLowerCase().endsWith('.json')) {
      try { JSON.parse(content) } catch { throw error('Invalid JSON; file was not saved') }
    }
    const target = await safePath(path, create)
    if (create) {
      try {
        await writeFile(target, content, { flag: 'wx' })
      } catch (err) {
        if (err.code === 'EEXIST') throw error('File already exists', 409)
        throw err
      }
    } else {
      const existing = await read(path)
      if (!existing.editable) throw error('This file is not UTF-8 text and cannot be edited', 415)
      if (!expectedVersion || existing.version !== expectedVersion) throw error('File changed on the server; reload before saving', 409)
      await writeFile(target, content, { flag: constants.O_WRONLY | constants.O_TRUNC | constants.O_NOFOLLOW })
    }
    return { path, content, version: version(Buffer.from(content)) }
  }

  async function remove(path, expectedVersion) {
    const existing = await read(path)
    if (!expectedVersion || existing.version !== expectedVersion) throw error('File changed on the server; reload before deleting', 409)
    await unlink(await safePath(path))
  }

  return { list, read, save, remove }
}
