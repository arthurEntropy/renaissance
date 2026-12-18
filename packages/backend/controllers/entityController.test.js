import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = await mkdtemp(join(tmpdir(), 'renaissance-entities-'))
process.env.DATA_DIR = root
const { deleteEntity, updateEntity, transferEquipment } = await import('./entityController.js')
const { saveFile } = await import('../utils/fileService.js')
after(() => rm(root, { recursive: true, force: true }))

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this },
  json(body) { this.body = body; return this },
})

test('hard deletion uses the ID even for duplicate names and renamed files', async () => {
  const dir = join(root, 'equipment')
  saveFile({ id: 'one', name: 'Same' }, dir)
  saveFile({ id: 'two', name: 'Same' }, dir)
  await writeFile(join(dir, 'unusual.json'), JSON.stringify({ id: 'three', name: 'Renamed' }))

  let res = response()
  deleteEntity('equipment')({ params: { id: 'two' } }, res)
  assert.equal(res.statusCode, 200)
  assert.deepEqual((await readdir(dir)).sort(), ['same.json', 'unusual.json'])
  assert.equal(JSON.parse(await readFile(join(dir, 'same.json'))).id, 'one')

  res = response()
  deleteEntity('equipment')({ params: { id: 'three' } }, res)
  assert.equal(res.statusCode, 200)
  res = response()
  deleteEntity('equipment')({ params: { id: 'missing' } }, res)
  assert.equal(res.statusCode, 404)
  assert.deepEqual(await readdir(dir), ['same.json'])
})

test('update rejects a URL and body ID mismatch', async () => {
  const res = response()
  updateEntity('equipment')({ params: { id: 'one' }, body: { id: 'two', name: 'Other' } }, res)
  assert.equal(res.statusCode, 400)
  assert.equal(JSON.parse(await readFile(join(root, 'equipment', 'same.json'))).id, 'one')
})

test('transfer rejects self-transfer and non-integer quantities without changing data', async () => {
  const dir = join(root, 'playerCharacters')
  await mkdir(dir)
  const original = { id: 'source', name: 'Source', ownerId: 'owner', equipment: [{ id: 'item', quantity: 3 }] }
  await writeFile(join(dir, 'source.json'), JSON.stringify(original))
  for (const body of [
    { equipmentId: 'item', recipientCharacterId: 'source', quantity: 1 },
    ...[0, -1, 1.5, '1', Infinity].map(quantity => ({ equipmentId: 'item', recipientCharacterId: 'other', quantity })),
  ]) {
    const res = response()
    transferEquipment({ params: { id: 'source' }, body, user: { uid: 'owner', role: 'user' } }, res)
    assert.equal(res.statusCode, 400)
  }
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'source.json'))), original)
})

test('partial and full transfers conserve equipment quantities', async () => {
  const dir = join(root, 'playerCharacters')
  const recipient = { id: 'target', name: 'Target', ownerId: 'owner', equipment: [] }
  await writeFile(join(dir, 'target.json'), JSON.stringify(recipient))
  for (const [index, quantity] of [1, 2].entries()) {
    const res = response()
    transferEquipment({
      params: { id: 'source' },
      body: { equipmentId: 'item', recipientCharacterId: 'target', quantity, sourceRevision: index },
      user: { uid: 'owner', role: 'user' },
    }, res)
    assert.equal(res.statusCode, 200)
  }
  const source = JSON.parse(await readFile(join(dir, 'source.json')))
  const target = JSON.parse(await readFile(join(dir, 'target.json')))
  assert.deepEqual(source.equipment, [])
  assert.equal(target.equipment[0].quantity, 3)
  assert.equal(source.revision, 2)
  assert.equal(target.revision, 2)
})

test('character updates and transfers reject stale revisions', async () => {
  const dir = join(root, 'playerCharacters')
  const initial = { id: 'editor', name: 'Editor', ownerId: 'owner', equipment: [{ id: 'item', quantity: 2 }] }
  await writeFile(join(dir, 'editor.json'), JSON.stringify(initial))
  const update = (body) => {
    const res = response()
    updateEntity('characters')({ params: { id: 'editor' }, body, user: { uid: 'owner' } }, res)
    return res
  }
  assert.equal(update({ ...initial }).statusCode, 400)
  const saved = update({ ...initial, revision: 0, name: 'Changed' })
  assert.equal(saved.body.revision, 1)
  assert.equal(update({ ...initial, revision: 0 }).statusCode, 409)

  const staleTransfer = response()
  transferEquipment({
    params: { id: 'editor' },
    body: { equipmentId: 'item', recipientCharacterId: 'target', quantity: 1, sourceRevision: 0 },
    user: { uid: 'owner' },
  }, staleTransfer)
  assert.equal(staleTransfer.statusCode, 409)
  const current = JSON.parse(await readFile(join(dir, 'changed.json')))
  assert.equal(current.name, 'Changed')
  assert.equal(current.equipment[0].quantity, 2)
})
