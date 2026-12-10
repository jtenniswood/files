import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const origin = `http://${process.env.FILES_BIND_ADDRESS}:${process.env.FILES_PORT}`
let cookie

async function request(path, { method = 'GET', status = 200, host, json, body } = {}) {
	const headers = new Headers()
	if (host)
		headers.set('Host', host)
	if (cookie)
		headers.set('Cookie', cookie)
	if (method !== 'GET')
		headers.set('Origin', origin)
	if (json !== undefined) {
		headers.set('Content-Type', 'application/json')
		body = JSON.stringify(json)
	}
	const response = await fetch(new URL(path, origin), {
		method,
		headers,
		body,
		redirect: 'manual',
		signal: AbortSignal.timeout(10_000),
	})
	assert.equal(response.status, status, `${method} ${path}`)
	return response
}

assert.match(await (await request('/')).text(), /<title>Files<\/title>/)
await request('/', { host: 'untrusted.test', status: 403 })
await request('/v1/folder?path=/DATA', { status: 401 })

const password = randomBytes(24).toString('hex')
const setup = await request('/v1/auth/setup', {
	method: 'POST',
	json: { password, setupCode: process.env.FILES_SMOKE_SETUP_CODE },
})
assert.equal((await setup.json()).data.user.username, 'admin')
const login = await request('/v1/auth/login', { method: 'POST', json: { password } })
assert.equal((await login.json()).data.user.username, 'admin')
cookie = login.headers.get('set-cookie')?.split(';', 1)[0]
assert.ok(cookie, 'Sign-in should return a session cookie')

await request('/v1/folder', { method: 'POST', json: { path: '/DATA/smoke' } })
const root = await (await request('/v1/folder?path=/DATA')).json()
assert.ok(root.data.content.some(entry => entry.name === 'smoke'))

const upload = '/v2/casaos/file/upload?path=/DATA/Drive&relativePath=notes.txt&totalChunks=1&chunkNumber=1'
const file = '/v1/file?path=/DATA/Drive/notes.txt'
await request(upload, { method: 'POST', body: 'initial' })
await request(upload, { method: 'POST', body: 'duplicate', status: 409 })
assert.equal(await (await request(file)).text(), 'initial')
await request(file, { method: 'PUT', json: { content: 'edited' } })
await request('/v1/batch/task', {
	method: 'POST',
	json: { type: 'copy', to: '/DATA/Drive', item: [{ from: '/DATA/smoke' }] },
})
await request('/v1/batch/task', {
	method: 'POST',
	json: { type: 'move', to: '/DATA/smoke', item: [{ from: '/DATA/Drive/notes.txt' }] },
})
assert.equal(await readFile('/data/smoke/notes.txt', 'utf8'), 'edited')
const drive = await (await request('/v1/folder?path=/DATA/Drive')).json()
assert.deepEqual(drive.data.content.map(entry => entry.name), ['smoke'])
