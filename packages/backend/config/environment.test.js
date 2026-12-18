import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

test('loads root .env before dependent modules and preserves existing environment variables', async (t) => {
  const directory = await mkdtemp(join(dirname(fileURLToPath(import.meta.url)), '.environment-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const configDirectory = join(directory, 'packages/backend/config')
  await mkdir(configDirectory, { recursive: true })
  await writeFile(join(configDirectory, 'environment.js'), await readFile(new URL('./environment.js', import.meta.url)))
  await writeFile(join(directory, '.env'), 'DATA_DIR=from-file\nR2_BUCKET=from-file\n')
  await writeFile(join(directory, 'observer.mjs'), 'export const observed = [process.env.DATA_DIR, process.env.R2_BUCKET]\n')
  await writeFile(join(directory, 'entry.mjs'), [
    "import './packages/backend/config/environment.js'",
    "import { observed } from './observer.mjs'",
    'console.log(JSON.stringify(observed))',
  ].join('\n'))
  const output = execFileSync(process.execPath, [join(directory, 'entry.mjs')], {
    env: { PATH: process.env.PATH, R2_BUCKET: 'from-process' },
    encoding: 'utf8',
  })
  assert.deepEqual(JSON.parse(output), ['from-file', 'from-process'])
})
