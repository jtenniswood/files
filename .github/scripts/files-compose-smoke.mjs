import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { request as sendRequest } from 'node:http'

const origin = `http://${process.env.FILES_BIND_ADDRESS}:${process.env.FILES_PORT}`
let cookie

async function request(path, { method = 'GET', status = 200, host, json, body } = {}) {
	const headers = {}
	if (host)
		headers.Host = host
	if (cookie)
		headers.Cookie = cookie
	if (method !== 'GET')
		headers.Origin = origin
	if (json !== undefined) {
		headers['Content-Type'] = 'application/json'
		body = JSON.stringify(json)
	}

	const response = await new Promise((resolve, reject) => {
		const connection = sendRequest(new URL(path, origin), {
			method,
			headers,
			signal: AbortSignal.timeout(10_000),
		}, resolve)
		connection.on('error', reject)
		connection.end(body)
	})
	const chunks = []
	for await (const chunk of response)
		chunks.push(chunk)
	assert.equal(response.statusCode, status, `${method} ${path}`)
	return { text: Buffer.concat(chunks).toString('utf8'), headers: response.headers }
}

const filesRoot = process.env.FILES_ROOT || '/DATA'
const drivePath = `${filesRoot}/Drive`
const smokePath = `${filesRoot}/smoke`
const folder = path => `/v1/folder?${new URLSearchParams({ path })}`

assert.match((await request('/')).text, /<title>Files<\/title>/)
await request('/', { host: 'untrusted.test', status: 403 })
await request(folder(filesRoot), { status: 401 })

const password = randomBytes(24).toString('hex')
await request('/v1/auth/setup', { method: 'POST', json: { password }, status: 403 })
const setup = await request('/v1/auth/setup', {
	method: 'POST',
	json: { password, setupCode: process.env.FILES_SMOKE_SETUP_CODE },
})
assert.equal(JSON.parse(setup.text).data.user.username, 'admin')
const login = await request('/v1/auth/login', { method: 'POST', json: { password } })
assert.equal(JSON.parse(login.text).data.user.username, 'admin')
cookie = login.headers['set-cookie']?.[0]?.split(';', 1)[0]
assert.ok(cookie, 'Sign-in should return a session cookie')

const roots = JSON.parse((await request('/v1/file/roots')).text).data
assert.deepEqual(roots.roots, [filesRoot])
assert.deepEqual(roots.mount_points, [filesRoot, drivePath])
await request('/v1/folder', { method: 'POST', json: { path: smokePath } })
const root = JSON.parse((await request(folder(filesRoot))).text)
assert.ok(root.data.content.some(entry => entry.name === 'smoke'))

const upload = `/v2/casaos/file/upload?${new URLSearchParams({ path: drivePath, relativePath: 'notes.txt', totalChunks: 1, chunkNumber: 1 })}`
const filePath = `${drivePath}/notes.txt`
await request(upload, { method: 'POST', body: 'initial' })
await request(upload, { method: 'POST', body: 'duplicate', status: 409 })
assert.equal((await request(`/v1/file?${new URLSearchParams({ path: filePath })}`)).text, 'initial')
await request('/v1/file', { method: 'PUT', json: { path: filePath, content: 'edited' } })
await request('/v1/batch/task', {
	method: 'POST',
	json: { type: 'copy', to: drivePath, item: [{ from: smokePath }] },
})
await request('/v1/batch/task', {
	method: 'POST',
	json: { type: 'move', to: smokePath, item: [{ from: filePath }] },
})
assert.equal(await readFile('/data/smoke/notes.txt', 'utf8'), 'edited')
const drive = JSON.parse((await request(folder(drivePath))).text)
assert.deepEqual(drive.data.content.map(entry => entry.name), ['smoke'])
