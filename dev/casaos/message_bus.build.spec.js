import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'vitest'
import { buildEvents } from './message_bus.build.js'

it('waits for all definitions and preserves the event registration format and order', async (t) => {
	const root = await mkdtemp(join(tmpdir(), 'files-events-'))
	t.onTestFinished(() => rm(root, { recursive: true, force: true }))
	const gate = Promise.withResolvers()
	const build = buildEvents(root, {
		delayed: () => gate.promise,
		fast: async () => ({ name: 'second', properties: {} }),
	})
	await Promise.resolve()
	gate.resolve({
		name: 'first',
		properties: { id: 123 },
	})
	await build
	const catalog = join(root, 'var/lib/casaos/ui-message-bus.json')
	const original = await readFile(catalog, 'utf8')
	assert.deepEqual(JSON.parse(original), [
		{
			name: 'first',
			propertyTypeList: [
				{ name: 'id', discription: '', example: '' },
			],
		},
		{ name: 'second', propertyTypeList: [] },
	])
	const script = await readFile(join(root, 'etc/casaos/start.d/register-ui-events.sh'), 'utf8')
	assert.ok(script.startsWith('#!/bin/sh'))
	await assert.rejects(buildEvents(root, {
		invalid: async () => {
			throw new Error('missing event')
		},
	}), /missing event/)
	assert.equal(await readFile(catalog, 'utf8'), original)
	const blocked = join(root, 'blocked')
	await writeFile(blocked, 'not a directory')
	await assert.rejects(buildEvents(blocked, {}), { code: 'ENOTDIR' })
})
