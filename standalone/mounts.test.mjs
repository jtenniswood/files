import assert from 'node:assert/strict'
import { chmod, link, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { Readable } from 'node:stream'
import { it, vi } from 'vitest'
import { openStorage } from './storage.mjs'

// macOS and Linux bind mounts can reject links and renames even when the
// device numbers match. Exercise that boundary with real files and streams.
vi.mock('node:fs/promises', async (importOriginal) => {
	const fs = await importOriginal()
	return {
		...fs,
		link: vi.fn(fs.link),
		rename: vi.fn(fs.rename),
	}
})

async function mountedDrive(t) {
	const dir = await mkdtemp(join(tmpdir(), 'files-mounts-'))
	t.onTestFinished(() => rm(dir, { recursive: true, force: true }))
	const store = await openStorage(dir)
	const drive = join(store.root, 'Drive')
	await mkdir(drive)
	const fs = await vi.importActual('node:fs/promises')
	for (const [mock, operation] of [
		[link, fs.link],
		[rename, fs.rename],
	]) {
		mock.mockImplementation(async (from, to) => {
			if (from.startsWith(drive + sep) !== to.startsWith(drive + sep))
				throw Object.assign(new Error('Cross-device operation'), { code: 'EXDEV' })
			return operation(from, to)
		})
		t.onTestFinished(() => mock.mockReset())
	}
	return { store, drive }
}

it('publishes complete uploads and edits on a different mount, preserving permissions', async (t) => {
	const { store, drive } = await mountedDrive(t)
	const file = join(drive, 'notes.txt')
	const upload = text => store.upload('/DATA/Drive', 'notes.txt', Readable.from([text]), 64)
	await upload('first')
	await assert.rejects(upload('duplicate'), { status: 409 })
	assert.equal(await readFile(file, 'utf8'), 'first')
	await chmod(file, 0o640)
	await store.update('/DATA/Drive/notes.txt', 'edited')
	assert.equal((await stat(file)).mode & 0o777, 0o640)
	assert.equal(await readFile(file, 'utf8'), 'edited')
	assert.deepEqual(await readdir(drive), ['notes.txt'])
	assert.deepEqual(await readdir(store.state), [])
})

it('leaves the old file intact and cleans staging if publication fails', async (t) => {
	const { store, drive } = await mountedDrive(t)
	const file = join(drive, 'notes.txt')
	await writeFile(file, 'original')
	rename.mockRejectedValueOnce(Object.assign(new Error('full'), { code: 'ENOSPC' }))
	await assert.rejects(store.update('/DATA/Drive/notes.txt', 'partial'), { code: 'ENOSPC' })
	assert.equal(await readFile(file, 'utf8'), 'original')
	assert.deepEqual(await readdir(drive), ['notes.txt'])
})

it('validates a whole copy selection before publishing and keeps folder icons on cross-mount moves', async (t) => {
	const { store, drive } = await mountedDrive(t)
	await store.create('/DATA/docs', true)
	await store.create('/DATA/unsafe', true)
	await writeFile(join(store.root, 'docs', 'notes'), 'original')
	await symlink(store.state, join(store.root, 'unsafe', 'link'))
	const task = (type, ...names) => store.batchTask({
		type,
		to: '/DATA/Drive',
		item: names.map(name => ({ from: `/DATA/${name}` })),
	})
	await assert.rejects(task('copy', 'docs', 'unsafe'), { status: 403 })
	assert.deepEqual(await readdir(drive), [])
	await task('copy', 'docs')
	assert.equal(await readFile(join(drive, 'docs', 'notes'), 'utf8'), 'original')
	await store.rename('/DATA/docs', '/DATA/work')
	await store.setFolderIcon('/DATA/work', 'projects')
	await task('move', 'work')
	assert.equal((await store.list('/DATA/Drive')).content.find(item => item.name === 'work').folder_icon, 'projects')
	await assert.rejects(stat(join(store.root, 'work')), { code: 'ENOENT' })
	assert.deepEqual((await readdir(drive)).sort(), ['docs', 'work'])
})
