#!/usr/bin/env node
import { S3Client } from '@aws-sdk/client-s3'
import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import {
  atomicWrite, entryBytes, fileHash, indexZip, inventory, makeObjects, migrateRecord,
  renderRecord, sourceIdentity, uploadObjects, writePrivateReport
} from './imageMigration.js'

function argumentsFor(argv) {
  const command = argv.shift()
  const values = {}
  const flags = new Set(['offline', 'ack-public'])
  while (argv.length) {
    const option = argv.shift()
    if (!option.startsWith('--')) throw new Error(`Unexpected argument: ${option}`)
    const key = option.slice(2)
    if (Object.hasOwn(values, key)) throw new Error(`Repeated option: ${option}`)
    if (flags.has(key)) values[key] = true
    else {
      const value = argv.shift()
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${option}`)
      values[key] = value
    }
  }
  const allowed = {
    scan: ['data-dir'], report: ['data-dir', 'output'],
    initialize: ['data-dir', 'offline'],
    plan: ['data-dir', 'zip'],
    apply: ['data-dir', 'zip', 'offline', 'ack-public', 'report']
  }
  if (!allowed[command]) throw new Error('Expected command: scan, report, initialize, plan, or apply')
  for (const key of Object.keys(values)) if (!allowed[command].includes(key)) throw new Error(`Unknown option --${key}`)
  if (!values['data-dir']) throw new Error('--data-dir is required')
  if (['plan', 'apply'].includes(command) && !values.zip) throw new Error('--zip is required')
  if (['initialize', 'apply'].includes(command) && !values.offline) throw new Error('--offline is required; stop and isolate all writers first')
  if (command === 'apply' && (!values['ack-public'] || !values.report)) {
    throw new Error('apply requires --ack-public and --report; review all matched references before public upload')
  }
  return { command, values }
}

function summary(data, root) {
  let pending = 0
  let completed = 0
  let conflicts = 0
  const issues = []
  for (const item of data.files) {
    for (const image of item.record.imageMigration.images) {
      if (image.migrated) completed++
      else pending++
    }
    if (item.conflicts.length) {
      conflicts += item.conflicts.length
      issues.push({ file: path.relative(root, item.file), conflicts: item.conflicts.length })
    }
  }
  return {
    trackedFiles: data.files.length, activeReferences: data.references,
    pendingEntries: pending, completedEntries: completed, unsupportedReferences: data.unsupported,
    conflictingEntries: conflicts, issues
  }
}

function batchPlan(data, archive, root) {
  const matches = []
  let duplicateKeys = 0
  let unusedEntries = archive.unmatched
  let alreadyMigrated = 0
  for (const item of data.files) {
    for (const image of item.record.imageMigration.images) {
      if (image.migrated && archive.byIdentity.has(sourceIdentity(image.originalUrl))) alreadyMigrated++
    }
  }
  for (const [identity, entries] of archive.byIdentity) {
    const refs = data.identities.get(identity)
    if (!refs) { unusedEntries += entries.length; continue }
    const files = [...new Set(refs.map(ref => path.relative(root, ref.file)))].sort()
    if (entries.length !== 1) duplicateKeys++
    matches.push({ identity, archiveEntry: entries.length === 1 ? entries[0].fileName : null,
      duplicateEntries: entries.length > 1 ? entries.length : 0,
      files, references: refs.reduce((sum, ref) => sum + ref.count, 0) })
  }
  return { archiveEntries: archive.count, matchedImages: matches.length - duplicateKeys,
    duplicateKeys, unusedEntries, alreadyMigratedEntries: alreadyMigrated, matches }
}

function r2Configuration() {
  const endpoint = process.env.R2_ENDPOINT
  const bucket = process.env.R2_BUCKET
  const accessKeyId = process.env.R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
  const publicBase = process.env.IMAGE_PUBLIC_BASE_URL || 'https://images.renaissancegame.com'
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) throw new Error('Set R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in your private environment')
  for (const [name, value] of [['R2_ENDPOINT', endpoint], ['IMAGE_PUBLIC_BASE_URL', publicBase]]) {
    const parsed = new URL(value)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') {
      throw new Error(`${name} must be an HTTPS origin without credentials or a path`)
    }
  }
  return {
    client: new S3Client({
      region: 'auto', endpoint, credentials: { accessKeyId, secretAccessKey },
      requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED'
    }),
    bucket, publicBase: publicBase.replace(/\/$/, '')
  }
}

async function main() {
  const { command, values } = argumentsFor(process.argv.slice(2))
  const root = await realpath(values['data-dir'])
  if (!(await stat(root)).isDirectory()) throw new Error('--data-dir must be a directory')
  const data = await inventory(root)
  const report = { command, generatedAt: new Date().toISOString(), data: summary(data, root) }
  if (command === 'report') {
    report.entries = data.files.flatMap(item => item.record.imageMigration.images.map(image => ({
      file: path.relative(root, item.file),
      originalUrl: image.originalUrl,
      targetUrl: image.targetUrl,
      migrated: image.migrated,
      conflict: item.conflicts.includes(image.originalUrl),
      supportedIdentity: sourceIdentity(image.originalUrl)
    })))
    if (values.output) {
      const output = path.resolve(values.output)
      if (output === root || output.startsWith(`${root}${path.sep}`)) throw new Error('Store reports outside the data directory')
      await writePrivateReport(output, report)
      console.log(`Report saved: ${output}`)
      return
    }
  }
  if (command === 'scan' || command === 'report') {
    console.log(JSON.stringify(report, null, 2))
    return
  }
  if (command === 'initialize') {
    let updated = 0
    for (const item of data.files) {
      if (!item.changed) continue
      await atomicWrite(item.file, renderRecord(item.text, item.original, item.record), item.version)
      updated++
    }
    report.initializedFiles = updated
    console.log(JSON.stringify(report, null, 2))
    return
  }
  const archive = await indexZip(values.zip)
  try {
    report.batch = batchPlan(data, archive, root)
    if (command === 'plan') {
      console.log(JSON.stringify(report, null, 2))
      return
    }
    if (data.files.some(item => item.changed)) throw new Error('Run initialize on this offline dataset before apply')
    const reportPath = path.resolve(values.report)
    if (reportPath === root || reportPath.startsWith(`${root}${path.sep}`)) throw new Error('Store reports outside the data directory')
    const { client, bucket, publicBase } = r2Configuration()
    report.archiveSha256 = await fileHash(values.zip)
    report.results = []
    await writePrivateReport(reportPath, report)
    const records = new Map(data.files.map(item => [item.file, item]))
    let failures = 0
    for (const match of report.batch.matches) {
      if (match.duplicateEntries) {
        report.results.push({ identity: match.identity, status: 'ambiguous-archive-entries' })
        failures++
        await writePrivateReport(reportPath, report)
        continue
      }
      const refs = data.identities.get(match.identity)
      try {
        const zipEntry = archive.byIdentity.get(match.identity)[0]
        const bytes = await entryBytes(archive.zip, zipEntry)
        const objects = await makeObjects(match.identity, zipEntry, bytes)
        await uploadObjects(client, bucket, publicBase, objects)
        const target = `${publicBase}/${objects[0].key}`
        const affected = new Map()
        for (const ref of refs) {
          if (!affected.has(ref.file)) affected.set(ref.file, new Map())
          affected.get(ref.file).set(ref.url, target)
        }
        let migratedReferences = 0
        let migratedFiles = 0
        const conflicts = []
        for (const [file, targets] of affected) {
          const item = records.get(file)
          if (item.conflicts.some(url => targets.has(url))) {
            conflicts.push(path.relative(root, file))
            continue
          }
          const updated = structuredClone(item.record)
          const result = migrateRecord(updated, targets)
          if (result.replacements) {
            const serialized = renderRecord(item.text, item.record, updated)
            await atomicWrite(file, serialized, item.version)
            item.record = updated
            item.text = serialized
            item.conflicts = result.conflicts
            item.version = await fileHash(file)
            migratedReferences += result.replacements
            migratedFiles++
          }
          if (result.conflicts.length) conflicts.push(path.relative(root, file))
        }
        if (conflicts.length) failures++
        report.results.push({ identity: match.identity, status: conflicts.length ? 'conflict' : 'migrated',
          sourceSha256: objects[0].key.split('/')[4], target, migratedReferences, migratedFiles, conflicts })
      } catch (error) {
        failures++
        report.results.push({ identity: match.identity, status: 'failed', error: error.message })
      }
      await writePrivateReport(reportPath, report)
    }
    report.finishedAt = new Date().toISOString()
    report.failures = failures
    await writePrivateReport(reportPath, report)
    console.log(JSON.stringify(report, null, 2))
    if (failures) process.exitCode = 1
  } finally {
    archive.zip.close()
  }
}

main().catch(error => {
  console.error(`Image migration failed: ${error.message}`)
  process.exitCode = 1
})
