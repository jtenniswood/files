import assert from 'node:assert/strict'
import { chmod, link, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, stat, symlink, writeFile } from 'node:fs/promises'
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

it('validates a whole copy selection before publishing and preserves folder contents on cross-mount moves', async (t) => {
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
	await task('move', 'work')
	assert.equal(await readFile(join(drive, 'work', 'notes'), 'utf8'), 'original')
	await assert.rejects(stat(join(store.root, 'work')), { code: 'ENOENT' })
	assert.deepEqual((await readdir(drive)).sort(), ['docs', 'work'])
})

it('discovers only direct drive folders and protects drive roots and nested mounts', async (t) => {
	const dir = await mkdtemp(join(tmpdir(), 'files-drives-'))
	t.onTestFinished(() => rm(dir, { recursive: true, force: true }))
	const drives = join(await realpath(dir), 'mnt')
	await mkdir(join(drives, 'Media', 'nested', 'mount'), { recursive: true })
	await writeFile(join(drives, 'ignore'), 'file')
	await symlink(dir, join(drives, 'link'))
	const data = join(dir, 'data')
	const store = await openStorage(data, undefined, async () =>
		`1 0 0:1 / ${drives}/Media/nested/mount rw - ext4 /dev/test rw`, undefined, drives)
	assert.deepEqual(await store.mounts(), ['/DATA', '/mnt/Media'])
	await mkdir(join(drives, 'New Drive'))
	assert.deepEqual(await store.mounts(), ['/DATA', '/mnt/Media', '/mnt/New Drive'])
	assert.deepEqual((await store.list('/mnt')).content.map(item => item.name), ['Media', 'New Drive'])
	await assert.rejects(store.create('/mnt/Other', true), { status: 403 })
	await assert.rejects(store.remove(['/mnt/Media']), { status: 403 })
	await assert.rejects(store.rename('/mnt/Media', '/mnt/Other'), { status: 403 })
	await assert.rejects(store.remove(['/mnt/Media/nested']), { status: 409 })
	await assert.rejects(store.list('/mnt/link/data'), { status: 404 })
	await assert.rejects(store.list('/mnt/Media/../link'), { status: 400 })
	await assert.rejects(store.openFile('/mnt/ignore'), { status: 404 })

	await store.upload('/mnt/Media', 'docs/test', Readable.from(['hello']), 64)
	assert.equal(await readFile(join(drives, 'Media/docs/test'), 'utf8'), 'hello')
	assert.deepEqual((await store.archivePaths(['/mnt/Media/docs'])).get(drives), ['Media/docs'])
	await store.batchTask({
		type: 'move',
		item: [
			{ from: '/mnt/Media/docs' },
		],
		to: '/DATA',
	})
	assert.equal(await readFile(join(data, 'docs/test'), 'utf8'), 'hello')
})
