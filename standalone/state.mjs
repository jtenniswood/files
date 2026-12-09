import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { open, rename, rm } from 'node:fs/promises'

// Keep the account and file queues independent. Reject only the operation
// that failed, then let the next change run against the last committed state.
export function createChangeQueue(limit = Infinity, busyError) {
	let pending = Promise.resolve()
	let queued = 0
	return (operation) => {
		if (queued >= limit)
			throw busyError()
		queued++
		const result = pending.then(operation).finally(() => queued--)
		pending = result.catch(() => {})
		return result
	}
}

// Only a missing file means "first run". In particular, an unreadable or
// corrupt account file must never reopen setup.
export async function readState(path, { missing, maxBytes = Infinity, label }) {
	let file
	try {
		file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
	} catch (error) {
		if (error.code === 'ENOENT')
			return missing
		throw error
	}
	try {
		const stat = await file.stat()
		if (!stat.isFile() || stat.size > maxBytes)
			throw new Error(`Invalid Files ${label} file.`)
		return JSON.parse(await file.readFile('utf8'))
	} finally {
		await file.close()
	}
}

export async function writeState(path, data) {
	const temporary = `${path}.${randomUUID()}.tmp`
	const file = await open(temporary, 'wx', 0o600)
	try {
		try {
			await file.writeFile(JSON.stringify(data))
			await file.sync()
		} finally {
			await file.close()
		}
		await rename(temporary, path)
	} catch (error) {
		await rm(temporary, { force: true })
		throw error
	}
}
