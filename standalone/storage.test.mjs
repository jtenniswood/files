import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'vitest'
import { openStorage } from './storage.mjs'

async function fixture(t, getMountInfo) {
	const directory = await mkdtemp(join(tmpdir(), 'files-storage-'))
	t.onTestFinished(() => rm(directory, { recursive: true, force: true }))
	const store = await openStorage(directory, [], getMountInfo)
	await mkdir(join(directory, 'Media', 'Drive'), { recursive: true })
	await mkdir(join(directory, 'Destination'))
	await writeFile(join(directory, 'first'), 'first')
	await writeFile(join(directory, 'Media', 'Drive', 'keep'), 'keep')
	return store
}

it('protects hidden mounts and their parents before changing any item in a batch', async (t) => {
	const store = await fixture(t, async () => `1 0 0:1 / ${store.root}/Media/Drive rw - ext4 /dev/test rw`)
	for (const path of ['/DATA/Media', '/DATA/Media/Drive']) {
		const paths = ['/DATA/first', path]
		await assert.rejects(store.rename(path, `${path}-new`), { status: 409 })
		await assert.rejects(store.remove(paths), { status: 409 })
		await assert.rejects(store.batchTask({
			type: 'move',
			item: paths.map(from => ({ from })),
			to: '/DATA/Destination',
		}), { status: 409 })
	}
	assert.equal(await readFile(join(store.root, 'first'), 'utf8'), 'first')
	assert.equal(await readFile(join(store.root, 'Media', 'Drive', 'keep'), 'utf8'), 'keep')
	await store.remove(['/DATA/Media/Drive/keep'])
	assert.deepEqual(await store.list('/DATA/Media/Drive'), { content: [] })
})

it('leaves files intact if mount information is unavailable', async (t) => {
	const store = await fixture(t, async () => {
		throw new Error('unavailable')
	})
	await assert.rejects(store.remove(['/DATA/Media']), { status: 503 })
	assert.equal(await readFile(join(store.root, 'Media', 'Drive', 'keep'), 'utf8'), 'keep')
})

it('rejects overlapping move selections in either order before moving anything', async (t) => {
	const store = await fixture(t, async () => '')
	const item = [
		{ from: '/DATA/Media' },
		{ from: '/DATA/Media/Drive' },
	]
	for (const selection of [
		item,
		[...item].reverse(),
	]) {
		await assert.rejects(store.batchTask({ type: 'move', item: selection, to: '/DATA/Destination' }), { status: 409 })
		assert.deepEqual(await store.list('/DATA/Destination'), { content: [] })
	}
})

it('lists large folders in directory order while filtering unsafe and private entries', async (t) => {
	const store = await fixture(t, async () => '')
	const names = Array.from({ length: 65 }, (_, i) => `file-${i}`)
	await Promise.all(names.map(name => writeFile(join(store.root, name), name)))
	await symlink(join(store.root, 'first'), join(store.root, 'link'))
	await writeFile(join(store.root, 'bad\\name'), 'invalid')
	await writeFile(join(store.root, '.hidden'), 'hidden')
	await mkdir(join(store.root, 'Media', '.files-state'))
	const expected = (await readdir(store.root)).filter(name => !['.files-state', 'link', 'bad\\name'].includes(name))
	const { content } = await store.list('/DATA')
	assert.deepEqual(content.map(item => item.name), expected)
	assert.equal(content.find(item => item.name === 'file-64').size, 7)
	assert.equal(content.find(item => item.name === 'Media').is_dir, true)
	const nested = await store.list('/DATA/Media')
	assert.ok(nested.content.some(item => item.path === '/DATA/Media/.files-state'))
})
