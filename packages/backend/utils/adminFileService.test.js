import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createAdminFileService } from './adminFileService.js'

test('admin file operations search and safely edit files within the data directory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'admin-files-test-'))
  const data = join(root, 'data')
  try {
    await mkdir(join(data, 'nested'), { recursive: true })
    await writeFile(join(data, 'nested', 'one.json'), '{"name":"Dragon"}')
    await writeFile(join(data, 'nested', 'two.txt'), 'a dragon appears')
    await writeFile(join(data, 'nested', 'binary'), Buffer.from([0xff, 0x00]))
    await writeFile(join(root, 'outside.txt'), 'outside')
    await symlink(root, join(data, 'escape'))
    const files = createAdminFileService(data)

    assert.deepEqual(await files.list('ONE', 'dragon'), ['nested/one.json'])
    assert.deepEqual(await files.list('', 'DRAGON'), ['nested/one.json', 'nested/two.txt'])
    assert.ok((await files.list()).includes('nested/binary'))
    assert.equal((await files.read('nested/binary')).editable, false)
    await assert.rejects(files.read('../outside.txt'), /Invalid file path/)
    await assert.rejects(files.read('escape/outside.txt'), /Symbolic links/)
    await assert.rejects(files.save('nested/new.json', '{', null, true), /Invalid JSON/)
    await assert.rejects(files.save('missing/new.txt', 'text', null, true), /not found/)

    const created = await files.save('nested/new.json', '{"new":true}', null, true)
    await assert.rejects(files.save('nested/new.json', '{}', null, true), /already exists/)
    await writeFile(join(data, 'nested', 'new.json'), '{"new":false}')
    await assert.rejects(files.save(created.path, '{}', created.version), /changed on the server/)
    await assert.rejects(files.remove(created.path, created.version), /changed on the server/)
    const current = await files.read(created.path)
    const updated = await files.save(current.path, '{"new":2}', current.version)
    assert.equal(await readFile(join(data, updated.path), 'utf8'), '{"new":2}')
    await files.remove(updated.path, updated.version)
    await assert.rejects(files.read(updated.path), /not found/)
    const binary = await files.read('nested/binary')
    await files.remove(binary.path, binary.version)
    assert.equal(await readFile(join(root, 'outside.txt'), 'utf8'), 'outside')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
