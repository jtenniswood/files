import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'vitest'
import { openAccounts } from './accounts.mjs'
import { createChangeQueue, writeState } from './state.mjs'
import { openStorage } from './storage.mjs'

async function fixture(t) {
	const directory = await mkdtemp(join(tmpdir(), 'files-state-'))
	t.onTestFinished(() => rm(directory, { recursive: true, force: true }))
	return openStorage(directory)
}

it('keeps the last good starred items after a failed save and accepts a later change', async (t) => {
	const store = await fixture(t)
	const file = join(store.state, 'shortcuts.json')
	const pin = { name: 'Archive', path: '/DATA/Archive', icon: 'custom' }
	await store.setShortcuts([pin])
	const bad = { ...pin, nested: 1n }
	await assert.rejects(store.setShortcuts([bad]), TypeError)
	assert.deepEqual(await readdir(store.state), ['shortcuts.json'])
	assert.equal((await stat(file)).mode & 0o077, 0)
	assert.deepEqual(await (await openStorage(store.root)).shortcuts(), [pin])
	await store.setShortcuts([])
	assert.deepEqual(await store.shortcuts(), [])
})

it('does not follow a private state symlink or overwrite its target', async (t) => {
	const store = await fixture(t)
	const file = join(store.root, 'outside')
	await writeFile(file, '[]')
	await symlink(file, join(store.state, 'shortcuts.json'))
	await assert.rejects(store.shortcuts())
	await store.setShortcuts([
		{ name: 'x', path: '/DATA/x' },
	])
	assert.equal(await readFile(file, 'utf8'), '[]')
})

it('never interprets corrupt or oversized accounts as first-time setup', async (t) => {
	const store = await fixture(t)
	const file = join(store.state, 'accounts.json')
	assert.equal((await openAccounts(store.state)).setupRequired(), true)
	for (const invalid of [
		'{',
		'null',
		'[]',
		' '.repeat(1024 ** 2 + 1),
	]) {
		await writeFile(file, invalid)
		await assert.rejects(openAccounts(store.state))
	}
	await writeState(file, { version: 1, users: [] })
	await assert.rejects(openAccounts(store.state), /Invalid Files accounts/)
})

it('bounds outstanding changes, preserves order and recovers capacity after failure', async () => {
	const change = createChangeQueue(2, () => new Error('busy'))
	const gate = Promise.withResolvers()
	const events = []
	const first = change(() => gate.promise)
	const second = change(() => events.push(2))
	assert.throws(() => change(() => events.push(3)), /busy/)
	await Promise.resolve()
	assert.deepEqual(events, [])
	gate.reject(new Error('disk full'))
	await assert.rejects(first, /disk full/)
	await second
	await change(() => events.push(4))
	assert.deepEqual(events, [2, 4])
})
