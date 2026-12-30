import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { createHash, createHmac, generateKeyPairSync, scryptSync, sign } from 'node:crypto'
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it, vi } from 'vitest'
import { compressAssets } from './assets.mjs'
import { createFilesServer } from './server.mjs'
import { mountedPaths } from './storage.mjs'
import { acceptedStep } from './totp.mjs'

const account = { password: 'initial test passphrase' }
const cookieOf = response => response.headers.get('set-cookie')?.split(';')[0]

async function apiRequest(origin, route, { method = 'GET', body, cookie, headers } = {}) {
	return fetch(`${origin}${route}`, {
		method,
		headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { cookie }), ...headers },
		body: body && JSON.stringify(body),
	})
}

const submit = (origin, route, body, cookie, method = 'POST') => apiRequest(origin, route, { method, body, cookie })

async function startServer(options, t) {
	const server = await createFilesServer(options)
	t.onTestFinished(() => server.close())
	await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
	return { server, origin: `http://127.0.0.1:${server.address().port}` }
}

it('serves precompressed frontend assets with the original type and correct cache headers', async (t) => {
	const root = await mkdtemp(join(tmpdir(), 'files-compression-'))
	t.onTestFinished(() => rm(root, { recursive: true, force: true }))
	const assetsDirectory = join(root, 'assets')
	await mkdir(join(assetsDirectory, 'css'), { recursive: true })
	const source = 'body { color: red; }'.repeat(120)
	const asset = '/css/app.12345678.css'
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	await writeFile(join(assetsDirectory, asset), source)
	await compressAssets(assetsDirectory)
	const { origin } = await startServer({
		directory: join(root, 'data'),
		assetsDirectory,
	}, t)
	for (const [accept, encoding] of [
		['gzip, br', 'br'],
		['br;q=0.3, gzip', 'gzip'],
		['br;q=0, *', 'gzip'],
		['gzip;q=0, br;q=0', null],
		['identity', null],
		['identity;q=1, gzip;q=0.5', null],
	]) {
		const headers = { 'Accept-Encoding': accept }
		const res = await fetch(origin + asset, { headers })
		assert.equal(res.status, 200)
		assert.equal(res.headers.get('content-encoding'), encoding)
		assert.equal(res.headers.get('vary'), 'Accept-Encoding')
		assert.match(res.headers.get('content-type'), /^text\/css/)
		assert.match(res.headers.get('cache-control'), /immutable/)
		assert.equal(await res.text(), source)
		const head = await fetch(origin + asset, { method: 'HEAD', headers })
		assert.equal(head.headers.get('content-encoding'), encoding)
		assert.equal(head.headers.get('content-length'), res.headers.get('content-length'))
		assert.equal(await head.text(), '')
	}
	await writeFile(join(assetsDirectory, 'legacy.js'), source)
	const legacy = await fetch(`${origin}/legacy.js`)
	assert.equal(legacy.headers.get('content-encoding'), null)
	assert.equal(await legacy.text(), source)
	const home = await fetch(`${origin}/`)
	assert.equal(home.headers.get('cache-control'), 'no-store')
})

it('finds mount points inside the data directory and decodes their names', () => {
	const mountInfo = [
		'99 1 0:1 /host /data rw - ext4 /dev/root rw',
		'100 99 0:1 /work /data/Work rw - ext4 /dev/root rw',
		'101 99 0:2 / /data/Media\\040Drive rw - ext4 /dev/media rw',
		'102 99 0:3 / /data/Work/Archive rw - ext4 /dev/archive rw',
		'103 99 0:4 / /data/Work/Archive rw - tmpfs tmpfs rw',
		'104 1 0:5 / /data-other/Outside rw - tmpfs tmpfs rw',
	].join('\n')
	assert.deepEqual(mountedPaths(mountInfo, '/data'), ['/DATA/Media Drive', '/DATA/Work', '/DATA/Work/Archive'])
	assert.deepEqual(mountedPaths(mountInfo, '/data', []), ['/DATA'])
	assert.deepEqual(mountedPaths(mountInfo, '/data', ['/data/Media Drive', '/data/Documents']), ['/DATA', '/DATA/Media Drive'])
	assert.deepEqual(mountedPaths('', '/data', []), [])
})

it('uses the configured root for browsing, mounts and starred items', async (t) => {
	const workspace = await mkdtemp(join(tmpdir(), 'files-custom-root-'))
	t.onTestFinished(() => rm(workspace, { recursive: true, force: true }))
	const assetsDirectory = join(workspace, 'assets')
	const directory = await realpath(workspace).then(path => join(path, 'storage'))
	const state = join(directory, '.files-state')
	const archive = join(directory, 'Archive')
	const drivesDirectory = join(workspace, 'drives')
	const filesRoot = '/Team Files'
	await mkdir(assetsDirectory)
	await mkdir(state, { recursive: true })
	await mkdir(archive)
	await mkdir(join(drivesDirectory, 'Photos'), { recursive: true })
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	const pin = { name: 'Archive', path: '/DATA/Archive' }
	const drivePin = { name: 'Photos', path: '/mnt/Photos' }
	const shortcuts = join(state, 'shortcuts.json')
	await writeFile(shortcuts, JSON.stringify([pin, drivePin]))
	const { origin } = await startServer({
		assetsDirectory,
		directory,
		filesRoot,
		drivesDirectory,
		mountPoints: [archive],
		getMountInfo: async () => [
			'99 1 0:1 /host ' + directory + ' rw - ext4 /dev/root rw',
			'100 99 0:2 /archive ' + archive + ' rw - ext4 /dev/archive rw',
		].join('\n'),
	}, t)
	const cookie = cookieOf(await submit(origin, '/v1/auth/setup', account))
	const get = route => apiRequest(origin, route, { cookie })
	const shortcutRoute = '/v1/users/current/custom/shortcut'
	assert.deepEqual((await (await get('/v1/file/roots')).json()).data, {
		roots: [filesRoot],
		writable: [filesRoot, '/mnt/Photos'],
		mount_points: [filesRoot, `${filesRoot}/Archive`, '/mnt/Photos'],
	})
	assert.equal((await get('/v1/folder?path=/DATA')).status, 403)
	const { data } = await (await get(`/v1/folder?${new URLSearchParams({ path: filesRoot })}`)).json()
	assert.deepEqual(data.content.map(item => item.path), [`${filesRoot}/Archive`])
	const document = { name: 'Notes', path: `${filesRoot}/Notes.txt` }
	assert.equal((await submit(origin, '/v1/file', { path: document.path }, cookie)).status, 200)
	assert.equal(await readFile(join(directory, 'Notes.txt'), 'utf8'), '')
	assert.deepEqual((await (await get(shortcutRoute)).json()).data, [{ ...pin, path: `${filesRoot}/Archive` }, drivePin])
	assert.equal((await submit(origin, shortcutRoute, [document, drivePin], cookie)).status, 200)
	assert.deepEqual(JSON.parse(await readFile(shortcuts, 'utf8')), [{ ...document, path: '/DATA/Notes.txt' }, drivePin])
})

it('standalone Files serves and updates only the configured data directory', async (t) => {
	const directory = await mkdtemp(join(tmpdir(), 'recasaos-files-'))
	t.onTestFinished(() => rm(directory, { recursive: true, force: true }))
	const assetsDirectory = join(directory, 'assets')
	const dataDirectory = join(directory, 'data')
	await mkdir(assetsDirectory)
	await mkdir(dataDirectory)
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	await writeFile(join(directory, 'private.txt'), 'outside the data folder')
	await symlink(directory, join(dataDirectory, 'outside'))
	const state = join(dataDirectory, '.files-state')
	const previousEntry = join(state, 'e8dfcc3c-d292-478a-9d8f-fb961b52958c')
	await mkdir(previousEntry, { recursive: true })
	await writeFile(join(previousEntry, 'entry.json'), JSON.stringify({ path: '/DATA/old.txt', deleted_at: '2020-01-01T00:00:00Z' }))
	await writeFile(join(previousEntry, 'data'), 'previously deleted file')
	const options = { assetsDirectory, directory: dataDirectory, maxUploadBytes: 64 }
	const { origin } = await startServer(options, t)
	assert.equal((await fetch(`${origin}/v1/folder?path=/DATA`)).status, 401)
	assert.equal((await apiRequest(origin, '/v1/file/roots')).status, 401)
	const cookie = cookieOf(await submit(origin, '/v1/auth/setup', account))
	assert.ok(cookie)
	const request = (path, method = 'GET', body, extra = {}) => fetch(origin + path, {
		method,
		headers: { cookie, ...extra },
		body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
	})
	const list = async (path = '/DATA') => (await (await request(`/v1/folder?${new URLSearchParams({ path })}`)).json()).data.content

	assert.equal((await fetch(`${origin}/healthz`)).status, 200)
	const home = await request('/')
	assert.equal(home.status, 200)
	assert.equal(home.headers.get('www-authenticate'), null)
	assert.equal(await home.text(), '<title>Files</title>')
	assert.deepEqual(await list(), [])
	assert.deepEqual((await (await request('/v1/file/roots')).json()).data, {
		roots: ['/DATA'],
		writable: ['/DATA'],
		mount_points: ['/DATA'],
	})
	assert.equal((await request('/v1/folder?path=/DATA/outside')).status, 403)
	assert.equal((await request('/v3/file?path=/DATA/%2e%2e/private.txt')).status, 400)
	assert.equal((await request('/v1/folder?path=/DATA/.files-state')).status, 400)
	assert.equal((await request('/v1/file', 'POST', { path: '/DATA/cross-origin' }, { origin: 'https://example.test' })).status, 403)

	assert.equal((await request('/v1/folder', 'POST', { path: '/DATA/Docs' })).status, 200)
	assert.equal((await request('/v1/file', 'POST', { path: '/DATA/Docs/notes.txt' })).status, 200)
	assert.equal((await request('/v1/file', 'PUT', { path: '/DATA/Docs/notes.txt', content: 'hello' })).status, 200)
	const source = await request('/v1/file?path=/DATA/Docs/notes.txt')
	assert.equal(await source.text(), 'hello')
	const firstVersion = source.headers.get('x-files-version')
	assert.ok(firstVersion)
	const save = (version, content) => request('/v1/file', 'PUT', { path: '/DATA/Docs/notes.txt', version, content })
	const saved = await save(firstVersion, 'world')
	assert.equal(saved.status, 200)
	const nextVersion = saved.headers.get('x-files-version')
	assert.ok(nextVersion && nextVersion !== firstVersion)
	assert.equal((await save(firstVersion, 'stale')).status, 409)
	assert.equal(await readFile(join(dataDirectory, 'Docs/notes.txt'), 'utf8'), 'world')
	assert.equal((await save(nextVersion, 'hello')).status, 200)
	const partial = await request('/v3/file?path=/DATA/Docs/notes.txt', 'GET', undefined, { range: 'bytes=1-2' })
	assert.equal(partial.status, 206)
	assert.equal(await partial.text(), 'el')

	await writeFile(join(dataDirectory, 'Docs/photo.AVIF'), 'image bytes')
	const preview = await request('/v3/file?path=/DATA/Docs/photo.AVIF')
	assert.equal(preview.headers.get('content-type'), 'image/avif')
	assert.equal(preview.headers.get('content-disposition'), null)
	assert.equal(await preview.text(), 'image bytes')
	assert.match((await request('/v3/file?path=/DATA/Docs/photo.AVIF&download=1', 'HEAD')).headers.get('content-disposition'), /^attachment/)

	const model = Buffer.alloc(134)
	model.writeUInt32LE(1, 80)
	await writeFile(join(dataDirectory, 'Docs/model.STL'), model)
	const modelPreview = await request('/v3/file?path=/DATA/Docs/model.STL')
	assert.equal(modelPreview.headers.get('content-type'), 'model/stl')
	assert.equal(modelPreview.headers.get('content-disposition'), null)
	assert.deepEqual(Buffer.from(await modelPreview.arrayBuffer()), model)
	assert.match((await request('/v3/file?path=/DATA/Docs/model.STL&download=1', 'HEAD')).headers.get('content-disposition'), /^attachment/)

	const upload = name => `/v2/casaos/file/upload?${new URLSearchParams({ path: '/DATA', relativePath: name, totalChunks: '1', chunkNumber: '1' })}`
	assert.equal((await request(upload('Photos/hello, world.txt'), 'POST', 'uploaded')).status, 200)
	assert.equal(await readFile(join(dataDirectory, 'Photos/hello, world.txt'), 'utf8'), 'uploaded')
	assert.equal((await request(upload('Photos/hello, world.txt'), 'POST', 'overwrite')).status, 409)
	assert.equal((await request(upload('large.txt'), 'POST', 'x'.repeat(65))).status, 413)
	assert.equal((await request(upload('outside/private.txt'), 'POST', 'overwrite')).status, 403)
	assert.equal(await readFile(join(directory, 'private.txt'), 'utf8'), 'outside the data folder')

	assert.equal((await request('/v1/file/name', 'PUT', { old_path: '/DATA/Docs/notes.txt', new_path: '/DATA/Docs/renamed.txt' })).status, 200)
	assert.equal((await request('/v1/batch/task', 'POST', { item: [{ from: '/DATA/Docs/renamed.txt' }], type: 'copy', to: '/DATA' })).status, 200)
	assert.equal((await request('/v1/batch/task', 'POST', { item: [{ from: '/DATA/renamed.txt' }], type: 'move', to: '/DATA/Photos' })).status, 200)
	const archive = await request('/v1/batch?path=/DATA/Docs&path=/DATA/Photos/hello%2C%20world.txt')
	assert.equal(archive.status, 200)
	const contents = execFileSync('tar', ['-tzf', '-'], { input: Buffer.from(await archive.arrayBuffer()), encoding: 'utf8' })
	assert.match(contents, /Docs\/renamed\.txt/)
	assert.match(contents, /Photos\/hello, world\.txt/)

	assert.equal((await request('/v1/batch?to_trash=true', 'DELETE', ['/DATA/Docs'])).status, 400)
	assert.equal((await request('/v1/batch', 'DELETE', ['/DATA/Docs', '/DATA'])).status, 403)
	assert.equal(await readFile(join(dataDirectory, 'Docs/renamed.txt'), 'utf8'), 'hello')
	const stateBeforeDeletion = await readdir(state)
	assert.equal((await request('/v1/batch', 'DELETE', ['/DATA/Docs', '/DATA/Docs/renamed.txt', '/DATA/Photos'])).status, 200)
	assert.deepEqual(await list(), [])
	assert.deepEqual(await readdir(state), stateBeforeDeletion)
	assert.equal(await readFile(join(previousEntry, 'data'), 'utf8'), 'previously deleted file')
	assert.equal((await request('/v1/file/trash')).status, 404)
})

it('explains permission failures when creating or moving a folder', {
	skip: process.platform === 'win32' || process.getuid?.() === 0,
	timeout: 15000,
}, async (t) => {
	const directory = await mkdtemp(join(tmpdir(), 'recasaos-files-permissions-'))
	const assetsDirectory = join(directory, 'assets')
	const dataDirectory = join(directory, 'data')
	const destination = join(dataDirectory, 'Syncthing')
	await mkdir(assetsDirectory)
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	await mkdir(join(dataDirectory, 'New folder'), { recursive: true })
	await mkdir(destination, { mode: 0o555 })
	t.onTestFinished(async () => {
		await chmod(destination, 0o755)
		await rm(directory, { recursive: true, force: true })
	})
	const { origin } = await startServer({ assetsDirectory, directory: dataDirectory }, t)
	const cookie = cookieOf(await submit(origin, '/v1/auth/setup', account))
	assert.ok(cookie)

	const create = await submit(origin, '/v1/folder', { path: '/DATA/Syncthing/test' }, cookie)
	assert.equal(create.status, 403)
	assert.equal((await create.json()).message, 'Files could not create a folder in “/DATA/Syncthing”. Check that the Files service account has write access to this folder on the server.')

	const move = await submit(origin, '/v1/batch/task', {
		type: 'move',
		item: [{ from: '/DATA/New folder' }],
		to: '/DATA/Syncthing',
	}, cookie)
	assert.equal(move.status, 403)
	assert.equal((await move.json()).message, 'Files could not move the selection to “/DATA/Syncthing”. Check that the Files service account has write access to the source and destination folders on the server.')
	assert.deepEqual(await readdir(destination), [])
	assert.deepEqual(await readdir(join(dataDirectory, 'New folder')), [])
})

it('ignores saved folder icons and rejects changes from older clients', async (t) => {
	const directory = await mkdtemp(join(tmpdir(), 'recasaos-files-folder-icon-'))
	t.onTestFinished(() => rm(directory, { recursive: true, force: true }))
	const assetsDirectory = join(directory, 'assets')
	const dataDirectory = join(directory, 'data')
	const stateDirectory = join(dataDirectory, '.files-state')
	const folder = join(dataDirectory, 'Projects')
	await mkdir(assetsDirectory)
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	await mkdir(folder, { recursive: true })
	await mkdir(stateDirectory)
	const { dev, ino, birthtimeMs } = await stat(folder)
	await writeFile(join(stateDirectory, 'folder-icons.json'), JSON.stringify({ [`${dev}:${ino}:${birthtimeMs}`]: 'projects' }))

	const { origin } = await startServer({ assetsDirectory, directory: dataDirectory }, t)
	const cookie = cookieOf(await submit(origin, '/v1/auth/setup', account))
	const response = await apiRequest(origin, '/v1/folder?path=%2FDATA', { cookie })
	assert.equal(response.status, 200)
	const [entry] = (await response.json()).data.content
	assert.equal(entry.path, '/DATA/Projects')
	assert.equal(Object.hasOwn(entry, 'folder_icon'), false)

	const change = await submit(origin, '/v1/folder/icon', { path: entry.path, icon: 'music' }, cookie, 'PUT')
	assert.equal(change.status, 404)
}, 20000)

const networkAddress = '192.168.1.50'
const proxyHost = 'files.example.test'

it.for([
	{ mode: 'local' },
	{ mode: 'direct', directAddress: networkAddress },
	{ mode: 'proxy', publicOrigin: `https://${proxyHost}` },
])('checks request hosts and origins ($mode)', async ({ directAddress, publicOrigin }, t) => {
	const directory = await mkdtemp(join(tmpdir(), 'recasaos-files-local-'))
	t.onTestFinished(() => rm(directory, { recursive: true, force: true }))
	const assetsDirectory = join(directory, 'assets')
	const dataDirectory = join(directory, 'data')
	await mkdir(assetsDirectory)
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	const { origin } = await startServer({ assetsDirectory, directory: dataDirectory, directAddress, publicOrigin }, t)
	const cookie = cookieOf(await submit(origin, '/v1/auth/setup', account))
	assert.ok(cookie)
	const route = '/v1/folder?path=/DATA'

	assert.equal((await fetch(origin, { headers: { 'sec-fetch-site': 'none' } })).status, 200)
	assert.equal((await fetch(origin + route, { headers: { cookie } })).status, 200)
	const requestStatus = (path, options, body) => new Promise((resolve, reject) => {
		const request = httpRequest(origin + path, { ...options, headers: { cookie, ...options.headers } }, (response) => {
			response.resume()
			resolve(response.statusCode)
		}).on('error', reject)
		request.end(body)
	})
	assert.equal(await requestStatus(route, { headers: { host: 'untrusted.test' } }), 403)
	const directHost = `${networkAddress}:8080`
	assert.equal(await requestStatus(route, { headers: { host: directHost } }), directAddress ? 200 : 403)
	assert.equal(await requestStatus('/v1/file', {
		method: 'POST',
		headers: { host: directHost, origin: `http://${directHost}` },
	}, JSON.stringify({ path: '/DATA/direct.txt' })), directAddress ? 200 : 403)
	assert.equal(await requestStatus('/v1/file', {
		method: 'POST',
		headers: { host: directHost, origin: `http://${networkAddress}:8000` },
	}, JSON.stringify({ path: '/DATA/refused-direct.txt' })), 403)
	assert.equal(await requestStatus(route, { headers: { host: proxyHost } }), publicOrigin ? 200 : 403)
	const navigationHeaders = { 'host': proxyHost, 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'document' }
	assert.equal(await requestStatus('/', { headers: navigationHeaders }), publicOrigin ? 200 : 403)
	assert.equal(await requestStatus(route, { headers: navigationHeaders }), 403)
	assert.equal(await requestStatus('/v1/file', {
		method: 'POST',
		headers: { host: proxyHost, origin: `https://${proxyHost}` },
	}, JSON.stringify({ path: '/DATA/proxied.txt' })), publicOrigin ? 200 : 403)
	assert.equal(await requestStatus('/v1/file', {
		method: 'POST',
		headers: { host: proxyHost, origin: `http://${proxyHost}` },
	}, JSON.stringify({ path: '/DATA/refused.txt' })), 403)
	assert.equal((await fetch(origin + route, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403)
	assert.equal((await fetch(`${origin}/v1/file`, {
		method: 'POST',
		headers: { origin: 'http://localhost:5000' },
		body: JSON.stringify({ path: '/DATA/refused.txt' }),
	})).status, 403)
})

it('selects the configured sign-in mode even when both modes have credentials', async (t) => {
	const workspace = await mkdtemp(join(tmpdir(), 'files-auth-mode-'))
	t.onTestFinished(() => rm(workspace, { recursive: true, force: true }))
	const assetsDirectory = join(workspace, 'assets')
	await mkdir(assetsDirectory)
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	const options = { assetsDirectory, directory: join(workspace, 'data'), publicOrigin: `https://${proxyHost}` }
	const oidc = { issuer: 'https://id.example.test', clientId: 'files', clientSecret: 'test-client-secret' }
	const session = async (origin) => {
		const response = await apiRequest(origin, '/v1/auth/session')
		return (await response.json()).data
	}

	await assert.rejects(createFilesServer({ ...options, authMode: 'unknown' }), /FILES_AUTH_MODE/)
	await assert.rejects(createFilesServer({ ...options, authMode: 'oidc' }), /FILES_OIDC_ISSUER/)

	const passwordServer = await startServer({ ...options, oidc, authMode: 'password' }, t)
	assert.equal((await session(passwordServer.origin)).needsSetup, true)
	assert.equal((await submit(passwordServer.origin, '/v1/auth/setup', account)).status, 200)

	const oidcServer = await startServer({ ...options, oidc, authMode: 'oidc' }, t)
	assert.equal((await session(oidcServer.origin)).oidcEnabled, true)
	assert.equal((await submit(oidcServer.origin, '/v1/auth/login', account)).status, 404)

	const restored = await startServer({ ...options, oidc, authMode: 'password' }, t)
	assert.equal((await session(restored.origin)).needsSetup, false)
	assert.equal((await submit(restored.origin, '/v1/auth/login', account)).status, 200)
})

it('signs in through OIDC and accepts only the initiating browser and a valid ID token', async (t) => {
	const workspace = await mkdtemp(join(tmpdir(), 'files-oidc-'))
	t.onTestFinished(() => rm(workspace, { recursive: true, force: true }))
	const assetsDirectory = join(workspace, 'assets')
	await mkdir(assetsDirectory)
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	const publicOrigin = `https://${proxyHost}`
	const oidc = { issuer: 'https://id.example.test', clientId: 'files', clientSecret: 'test-client-secret' }
	const callback = '/v1/auth/oidc/callback'
	const { origin } = await startServer({ assetsDirectory, directory: join(workspace, 'data'), oidc, publicOrigin }, t)
	const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
	const { privateKey: otherKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
	let authorization
	let exchanges = 0
	let discoveryAvailable = false
	const realFetch = globalThis.fetch
	vi.stubGlobal('fetch', async (url, options) => {
		const endpoint = new URL(url)
		if (endpoint.origin !== oidc.issuer)
			return realFetch(url, options)
		if (endpoint.pathname === '/.well-known/openid-configuration') {
			if (!discoveryAvailable)
				return new Response(null, { status: 503 })
			return Response.json({
				issuer: oidc.issuer,
				authorization_endpoint: `${oidc.issuer}/authorize`,
				token_endpoint: `${oidc.issuer}/token`,
				jwks_uri: `${oidc.issuer}/jwks`,
				id_token_signing_alg_values_supported: ['ES256'],
				token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
			})
		}
		if (endpoint.pathname === '/jwks')
			return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'signing-key' }] })

		assert.equal(endpoint.pathname, '/token')
		exchanges++
		assert.equal(options.body.get('client_id'), oidc.clientId)
		assert.equal(options.body.get('client_secret'), oidc.clientSecret)
		assert.equal(options.body.get('redirect_uri'), publicOrigin + callback)
		const verifier = options.body.get('code_verifier')
		assert.equal(createHash('sha256').update(verifier).digest('base64url'), authorization.searchParams.get('code_challenge'))
		const code = options.body.get('code')
		const now = Math.floor(Date.now() / 1000)
		const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
		const claims = {
			iss: oidc.issuer,
			aud: oidc.clientId,
			sub: 'account-123',
			exp: now + 60,
			iat: now,
			nonce: code === 'wrong-nonce' ? 'different-nonce' : authorization.searchParams.get('nonce'),
			preferred_username: 'alice',
		}
		const payload = `${encode({ alg: 'ES256', kid: 'signing-key' })}.${encode(claims)}`
		const signature = sign('sha256', Buffer.from(payload), {
			key: code === 'bad-signature' ? otherKey : privateKey,
			dsaEncoding: 'ieee-p1363',
		}).toString('base64url')
		return Response.json({ access_token: 'test-token', token_type: 'Bearer', id_token: `${payload}.${signature}` })
	})
	t.onTestFinished(() => vi.unstubAllGlobals())

	const request = (path, { method = 'GET', cookie, headers, body } = {}) => new Promise((resolve, reject) => {
		const req = httpRequest(origin + path, {
			method,
			headers: { host: proxyHost, cookie, ...headers },
		}, (res) => {
			res.setEncoding('utf8')
			let text = ''
			res.on('data', (chunk) => { text += chunk })
			res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }))
		}).on('error', reject)
		req.end(body)
	})
	const session = '/v1/auth/session'
	const roots = '/v1/file/roots'
	const returnTo = '#/files?path=%2FDATA%2FArchive'
	const startPath = `/v1/auth/oidc/start?${new URLSearchParams({ returnTo })}`
	assert.equal((await realFetch(origin, { redirect: 'manual' })).headers.get('location'), `${publicOrigin}/`)
	assert.deepEqual(JSON.parse((await request(session, { cookie: '' })).text).data, {
		needsSetup: false, setupCodeRequired: false, user: null, oidcEnabled: true,
	})
	for (const path of ['/v1/auth/setup', '/v1/auth/login']) {
		const result = await request(path, { method: 'POST', cookie: '', headers: { 'content-type': 'application/json' }, body: '{}' })
		assert.equal(result.status, 404)
	}
	assert.equal((await request(startPath, { cookie: '' })).headers.location, `/?oidc=unavailable${returnTo}`)
	discoveryAvailable = true

	async function start() {
		const result = await request(startPath, { cookie: '' })
		assert.equal(result.status, 303)
		assert.match(result.headers['set-cookie'][0], /^__Host-files_oidc=.+; HttpOnly; Secure; SameSite=Lax$/)
		authorization = new URL(result.headers.location)
		assert.equal(authorization.origin, oidc.issuer)
		assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256')
		assert.equal(authorization.searchParams.get('redirect_uri'), publicOrigin + callback)
		return result.headers['set-cookie'][0].split(';')[0]
	}

	const callbackHeaders = { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'document' }
	const finish = (cookie, code, state = authorization.searchParams.get('state'), headers = callbackHeaders) =>
		request(`${callback}?${new URLSearchParams({ code, state })}`, { cookie, headers })
	const flowCookie = await start()
	assert.equal((await finish('', 'ok')).headers.location, '/?oidc=failed')
	assert.equal((await finish(flowCookie, 'ok', 'wrong-state')).headers.location, '/?oidc=failed')
	assert.equal((await finish(flowCookie, 'ok', undefined, { ...callbackHeaders, host: 'localhost' })).status, 403)
	assert.equal((await finish(flowCookie, 'ok', undefined, { ...callbackHeaders, 'sec-fetch-dest': 'iframe' })).status, 403)
	assert.equal(exchanges, 0)

	const signedIn = await finish(flowCookie, 'ok')
	assert.equal(signedIn.headers.location, `/${returnTo}`)
	assert.match(signedIn.headers['set-cookie'][0], /^__Host-files_oidc=; Max-Age=0;/)
	assert.match(signedIn.headers['set-cookie'][1], /^__Host-files_session=[a-f\d]{64}; .+; SameSite=Strict; Secure$/)
	const cookie = signedIn.headers['set-cookie'][1].split(';')[0]
	assert.deepEqual(JSON.parse((await request(session, { cookie })).text).data.user, { username: 'alice', oidc: true })
	assert.equal((await request(roots, { cookie })).status, 200)
	assert.equal((await request(roots, { cookie, headers: callbackHeaders })).status, 403)
	assert.equal((await finish(flowCookie, 'ok')).headers.location, '/?oidc=failed')
	assert.equal(exchanges, 1)

	for (const code of ['wrong-nonce', 'bad-signature']) {
		const failed = await finish(await start(), code)
		assert.equal(failed.headers.location, `/?oidc=failed${returnTo}`)
		assert.equal(failed.headers['set-cookie'].length, 1)
	}
	assert.equal((await request('/v1/auth/logout', { method: 'POST', cookie })).status, 200)
	assert.equal((await request(roots, { cookie })).status, 401)
})

function totpCode(secret, time) {
	const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
	const bits = [...secret].map(char => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('')
	const key = Buffer.from(bits.match(/.{8}/g).map(byte => Number.parseInt(byte, 2)))
	const counter = Buffer.alloc(8)
	counter.writeBigUInt64BE(BigInt(Math.floor(time / 30_000)))
	const result = createHmac('sha1', key).update(counter).digest()
	return String((result.readUInt32BE(result.at(-1) & 15) & 0x7FFFFFFF) % 1_000_000).padStart(6, '0')
}

it('matches the RFC 6238 SHA-1 example and refuses to reuse an accepted step', () => {
	const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
	assert.equal(acceptedStep(secret, '287082', -1, 59_000), 1)
	assert.equal(acceptedStep(secret, '287082', 1, 59_000), null)
})

it('protects the default account and preserves the original administrator on upgrade', { timeout: 20_000 }, async (t) => {
	const now = Date.now()
	const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
	t.onTestFinished(() => clock.mockRestore())
	const directory = await mkdtemp(join(tmpdir(), 'recasaos-files-accounts-'))
	t.onTestFinished(() => rm(directory, { recursive: true, force: true }))
	const assetsDirectory = join(directory, 'assets')
	await mkdir(assetsDirectory)
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	const options = { assetsDirectory, directory: join(directory, 'data'), setupCode: 'first-run-test-code' }
	const { origin, server } = await startServer(options, t)
	const status = target => apiRequest(target, '/v1/auth/session').then(response => response.json())
	const login = (target, code) => submit(target, '/v1/auth/login', { ...account, code })
	const manageUsers = '/v1/auth/users'
	const listFiles = '/v1/folder?path=/DATA'
	const secondFactor = '/v1/users/2fa/'
	const setup = '/v1/auth/setup'
	const accountsPath = join(options.directory, '.files-state', 'accounts.json')
	const member = { username: 'Member', password: 'member test passphrase' }
	assert.deepEqual((await status(origin)).data, { needsSetup: true, setupCodeRequired: true, user: null })
	for (const path of [listFiles, '/v3/file?path=/DATA/a.txt', '/v1/batch?path=/DATA/a.txt', manageUsers])
		assert.equal((await apiRequest(origin, path)).status, 401)
	assert.equal((await apiRequest(origin, '/v2/casaos/file/upload', { method: 'POST' })).status, 401)
	assert.equal((await submit(origin, setup, account)).status, 403)
	const setupBody = { ...account, setupCode: options.setupCode }
	const both = await Promise.all([submit(origin, setup, setupBody), submit(origin, setup, setupBody)])
	const setupResponse = both.find(response => response.status === 200)
	assert.equal(both.find(response => response !== setupResponse).status, 409)
	let ownerCookie = cookieOf(setupResponse)
	assert.match(setupResponse.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/)
	assert.deepEqual((await setupResponse.json()).data.user, { username: 'admin', totp_enabled: false })
	assert.equal((await apiRequest(origin, listFiles, { cookie: ownerCookie })).status, 200)
	assert.equal((await apiRequest(origin, manageUsers, { method: 'POST', body: member, cookie: ownerCookie, headers: { origin: 'https://other.test' } })).status, 403)
	assert.equal((await apiRequest(origin, manageUsers, { cookie: ownerCookie })).status, 404)
	assert.equal((await submit(origin, manageUsers, member, ownerCookie)).status, 404)
	assert.equal((await submit(origin, manageUsers, member, ownerCookie, 'DELETE')).status, 404)
	assert.equal((await submit(origin, manageUsers + '/password', member, ownerCookie, 'PUT')).status, 404)
	assert.equal((await submit(origin, manageUsers + '/2fa', member, ownerCookie, 'DELETE')).status, 404)
	assert.equal((await submit(origin, secondFactor + 'enable', { code: '000000' }, ownerCookie)).status, 410)
	const { data: enrollment } = await (await submit(origin, secondFactor + 'setup', account, ownerCookie)).json()
	const authenticatorUrl = new URL(enrollment.otpauth_url)
	assert.equal(authenticatorUrl.protocol, 'otpauth:')
	assert.equal(authenticatorUrl.hostname, 'totp')
	assert.equal(decodeURIComponent(authenticatorUrl.pathname), '/Files:admin')
	assert.equal(authenticatorUrl.searchParams.get('issuer'), 'Files')
	const enabled = await submit(origin, `${secondFactor}enable`, { code: totpCode(enrollment.secret, Date.now() - 30_000) }, ownerCookie)
	assert.equal(enabled.status, 200)
	const previousCookie = ownerCookie
	ownerCookie = cookieOf(enabled)
	const { data: { recovery_codes: recoveryCodes } } = await enabled.json()
	assert.equal(recoveryCodes.length, 8)
	assert.equal((await apiRequest(origin, listFiles, { cookie: previousCookie })).status, 401)
	assert.equal((await apiRequest(origin, listFiles, { cookie: ownerCookie })).status, 200)
	const challenge = await login(origin)
	assert.equal(cookieOf(challenge), undefined)
	assert.deepEqual((await challenge.json()).data, { requiresCode: true })
	const code = totpCode(enrollment.secret, Date.now())
	assert.equal((await login(origin, code)).status, 200)
	assert.equal((await login(origin, code)).status, 401)
	const usedRecovery = await login(origin, recoveryCodes[0])
	const recoveryCookie = cookieOf(usedRecovery)
	assert.ok(recoveryCookie)
	assert.equal((await login(origin, recoveryCodes[0])).status, 401)
	assert.equal((await submit(origin, '/v1/auth/logout', undefined, recoveryCookie)).status, 200)
	assert.equal((await apiRequest(origin, listFiles, { cookie: recoveryCookie })).status, 401)
	// Simulate a pre-upgrade account file with a custom owner name and both legacy roles.
	await new Promise(resolve => server.close(resolve))
	const records = JSON.parse(await readFile(accountsPath, 'utf8'))
	assert.equal(records.users.length, 1)
	records.users[0].username = 'OriginalOwner'
	const salt = '1'.repeat(32)
	const hash = scryptSync(member.password, Buffer.from(salt, 'hex'), 64, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 ** 2 }).toString('hex')
	records.users.push(
		{ username: member.username, password: { salt, hash }, role: 'member', totp: null },
		{ username: 'OtherAdmin', password: { salt, hash }, role: 'admin', totp: null },
	)
	await writeFile(accountsPath, JSON.stringify(records))

	const { origin: restarted } = await startServer(options, t)
	assert.equal((await status(restarted)).data.needsSetup, false)
	assert.equal((await apiRequest(restarted, listFiles, { cookie: ownerCookie })).status, 401)
	assert.equal((await submit(restarted, '/v1/auth/login', { password: member.password })).status, 401)
	assert.equal((await submit(restarted, '/v1/auth/login', { username: 'OtherAdmin', password: member.password })).status, 401)
	assert.equal((await login(restarted, recoveryCodes[0])).status, 401)
	const signedInAgain = await login(restarted, recoveryCodes[1])
	assert.equal(signedInAgain.status, 200)
	assert.deepEqual((await signedInAgain.json()).data.user, { username: 'OriginalOwner', totp_enabled: true })
	const currentCookie = cookieOf(signedInAgain)
	const newPassword = 'rotated owner passphrase'
	const rotated = await submit(restarted, '/v1/auth/password', { currentPassword: account.password, password: newPassword }, currentCookie, 'PUT')
	assert.equal(rotated.status, 200)
	assert.equal((await apiRequest(restarted, listFiles, { cookie: currentCookie })).status, 401)
	assert.equal((await submit(restarted, secondFactor + 'disable', { password: newPassword }, cookieOf(rotated))).status, 200)
	assert.equal((await submit(restarted, '/v1/auth/login', { password: newPassword })).status, 200)

	const serialized = await readFile(accountsPath, 'utf8')
	assert.deepEqual(JSON.parse(serialized).users.map(user => user.username), ['OriginalOwner'])
	for (const secret of [account.password, member.password, newPassword, recoveryCodes[1]])
		assert.ok(!serialized.includes(secret))

	clock.mockReturnValue(now + 10 * 60 * 1000)
	const incorrectLogin = () => submit(restarted, '/v1/auth/login', { password: 'wrong password' })
	for (let attempt = 0; attempt < 12; attempt++)
		assert.equal((await incorrectLogin()).status, 401)
	assert.equal((await incorrectLogin()).status, 429)
})

it('compresses large folder listings only for clients that accept gzip', async (t) => {
	const root = await mkdtemp(join(tmpdir(), 'files-listing-'))
	t.onTestFinished(() => rm(root, { recursive: true, force: true }))
	const assetsDirectory = join(root, 'assets')
	const directory = join(root, 'data')
	await mkdir(assetsDirectory)
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	const { origin } = await startServer({ assetsDirectory, directory }, t)
	const cookie = cookieOf(await submit(origin, '/v1/auth/setup', account))
	const route = '/v1/folder?path=/DATA'
	const list = accept => apiRequest(origin, route, {
		cookie,
		headers: { 'Accept-Encoding': accept },
	})
	const empty = await list('gzip')
	assert.equal(empty.headers.get('content-encoding'), null)
	assert.deepEqual((await empty.json()).data.content, [])
	await Promise.all(Array.from({ length: 60 }, (_, i) => writeFile(join(directory, `notes-${i}.txt`), 'hello')))
	const plain = await list('gzip;q=0, br')
	assert.equal(plain.headers.get('content-encoding'), null)
	const expected = await plain.json()
	assert.equal(expected.data.content.length, 60)
	const compressed = await list('gzip, br')
	assert.equal(compressed.headers.get('content-encoding'), 'gzip')
	assert.equal(compressed.headers.get('vary'), 'Accept-Encoding')
	assert.equal(compressed.headers.get('cache-control'), 'no-store')
	assert.deepEqual(await compressed.json(), expected)
	await writeFile(join(directory, 'new.txt'), 'new')
	assert.equal((await (await list('gzip')).json()).data.content.length, 61)
})

it('controls SMB drives only for signed-in users and reports mounts visible to Files', async (t) => {
	const directory = await mkdtemp(join(tmpdir(), 'files-smb-drives-'))
	t.onTestFinished(() => rm(directory, { recursive: true, force: true }))
	const assetsDirectory = join(directory, 'assets')
	const data = join(directory, 'data')
	await mkdir(assetsDirectory)
	await mkdir(data)
	await mkdir(join(directory, 'smb', 'Media'), { recursive: true })
	const smbDirectory = await realpath(join(directory, 'smb'))
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	await writeFile(join(smbDirectory, 'Media', 'example.txt'), 'SMB file')
	await writeFile(join(data, 'local.txt'), 'local file')
	let mountInfo = ''
	const smbHost = vi.fn(async ({ action }) => {
		mountInfo = action === 'mount'
			? `90 89 0:90 / ${smbDirectory.replaceAll(' ', '\\040')}/Media rw - cifs //nas.local/Media rw`
			: ''
		return null
	})
	const { origin } = await startServer({
		directory: data,
		assetsDirectory,
		smbHost,
		smbDirectory,
		getMountInfo: async () => mountInfo,
	}, t)
	const route = '/v1/file/smb-drives'
	const drive = {
		address: 'smb://nas.local/Media',
		name: 'Media',
		username: 'guest',
		password: 'secret',
	}
	assert.equal((await submit(origin, route, drive)).status, 401)
	const setup = await submit(origin, '/v1/auth/setup', account)
	assert.equal(setup.status, 200)
	const cookie = cookieOf(setup)
	assert.equal((await submit(origin, route, { ...drive, address: 'smb://nas.local/Media/extra' }, cookie)).status, 400)
	const crossOrigin = await apiRequest(origin, route, {
		method: 'POST',
		body: drive,
		cookie,
		headers: { Origin: 'https://other.example' },
	})
	assert.equal(crossOrigin.status, 403)
	assert.equal(smbHost.mock.calls.length, 0)

	const attached = await submit(origin, route, drive, cookie)
	assert.equal(attached.status, 200)
	const path = '/smb/Media'
	const expected = [
		{ name: 'Media', path },
	]
	assert.deepEqual((await attached.json()).data, expected)
	const roots = await apiRequest(origin, '/v1/file/roots', { cookie })
	assert.deepEqual((await roots.json()).data.smb_drives, expected)
	const list = path => apiRequest(origin, `/v1/folder?path=${encodeURIComponent(path)}`, { cookie }).then(response => response.json())
	assert.deepEqual((await list('/DATA')).data.content.map(item => item.name), ['local.txt'])
	assert.deepEqual((await list('/smb')).data.content.map(item => item.path), [path])
	assert.deepEqual((await list(path)).data.content.map(item => item.path), [`${path}/example.txt`])

	const upload = new URLSearchParams({
		path,
		relativePath: 'nested/new.txt',
		totalChunks: '1',
		chunkNumber: '1',
	})
	const uploaded = await fetch(`${origin}/v2/casaos/file/upload?${upload}`, {
		method: 'POST',
		body: 'uploaded to SMB',
		headers: { Cookie: cookie },
	})
	assert.equal(uploaded.status, 200)
	assert.equal(await readFile(join(smbDirectory, 'Media', 'nested', 'new.txt'), 'utf8'), 'uploaded to SMB')

	const archive = await apiRequest(origin, `/v1/batch?path=/DATA/local.txt&path=${path}/example.txt`, { cookie })
	assert.equal(archive.status, 200)
	const contents = execFileSync('tar', ['-tzf', '-'], {
		input: Buffer.from(await archive.arrayBuffer()),
		encoding: 'utf8',
	})
	assert.deepEqual(contents.trim().split('\n'), ['local.txt', 'Media/example.txt'])
	assert.equal((await submit(origin, '/v1/batch', [path], cookie, 'DELETE')).status, 409)

	const rename = { name: 'Media', displayName: ' My backups ' }
	assert.equal((await submit(origin, route, rename, undefined, 'PUT')).status, 401)
	assert.equal((await submit(origin, route, { ...rename, displayName: 'bad/path' }, cookie, 'PUT')).status, 400)
	assert.equal((await submit(origin, route, { ...rename, name: 'Missing' }, cookie, 'PUT')).status, 404)
	const renamed = await submit(origin, route, rename, cookie, 'PUT')
	assert.equal(renamed.status, 200)
	const labeled = [{ name: 'Media', path, displayName: 'My backups' }]
	assert.deepEqual((await renamed.json()).data, labeled)
	const refreshedRoots = await apiRequest(origin, '/v1/file/roots', { cookie })
	assert.deepEqual((await refreshedRoots.json()).data.smb_drives, labeled)
	const originalMountInfo = mountInfo
	mountInfo = mountInfo.replace('//nas.local/Media', '//other.local/Media')
	const reusedRoots = await apiRequest(origin, '/v1/file/roots', { cookie })
	assert.deepEqual((await reusedRoots.json()).data.smb_drives, expected)
	mountInfo = originalMountInfo
	assert.equal(smbHost.mock.calls.length, 1)

	const detached = await submit(origin, route, { name: 'Media' }, cookie, 'DELETE')
	assert.equal(detached.status, 200)
	assert.deepEqual((await detached.json()).data, [])
	assert.equal((await apiRequest(origin, `/v1/folder?path=${path}`, { cookie })).status, 404)
	smbHost.mockResolvedValueOnce(null)
	assert.equal((await submit(origin, route, drive, cookie)).status, 503)
})

it('marks exact Samba share roots and refreshes them as host settings change', async (t) => {
	const directory = await mkdtemp(join(tmpdir(), 'files-samba-'))
	t.onTestFinished(() => rm(directory, { recursive: true, force: true }))
	const assetsDirectory = join(directory, 'assets')
	const dataDirectory = join(directory, 'data')
	await mkdir(assetsDirectory)
	await writeFile(join(assetsDirectory, 'index.html'), '<title>Files</title>')
	await mkdir(join(dataDirectory, 'Documents', 'Nested'), { recursive: true })
	await mkdir(join(dataDirectory, 'Documents backup'))
	await writeFile(join(dataDirectory, 'report.txt'), 'report')

	let paths = ['Documents', 'report.txt']
	const readSambaShares = vi.fn(async () => paths)
	const { origin } = await startServer({ assetsDirectory, directory: dataDirectory, readSambaShares }, t)
	const route = '/v1/folder?path=/DATA'
	assert.equal((await apiRequest(origin, route)).status, 401)
	assert.equal(readSambaShares.mock.calls.length, 0)
	const cookie = cookieOf(await submit(origin, '/v1/auth/setup', account))
	const badges = async (path = '') => {
		const response = await apiRequest(origin, route + path, { cookie })
		assert.equal(response.status, 200)
		const { data } = await response.json()
		return data.content.filter(item => item.extensions?.samba_shared).map(item => item.name)
	}

	assert.deepEqual(await badges(), ['Documents'])
	assert.deepEqual(await badges('/Documents'), [])
	paths = ['Documents/Nested']
	assert.deepEqual(await badges(), [])
	assert.deepEqual(await badges('/Documents'), ['Nested'])
	readSambaShares.mockRejectedValueOnce(new Error('Samba unavailable'))
	assert.deepEqual(await badges('/Documents'), [])
	assert.deepEqual(await badges('/Documents'), ['Nested'])
})

it('returns writable host drives alongside DATA and refreshes them on reload', async (t) => {
	const dir = await mkdtemp(join(tmpdir(), 'files-host-drives-'))
	t.onTestFinished(() => rm(dir, { recursive: true, force: true }))
	const drivesDirectory = join(dir, 'mnt')
	await mkdir(join(drivesDirectory, 'Photos'), { recursive: true })
	await writeFile(join(dir, 'index.html'), '<title>Files</title>')
	const { origin } = await startServer({
		assetsDirectory: dir,
		directory: join(dir, 'data'),
		drivesDirectory,
	}, t)
	const cookie = cookieOf(await submit(origin, '/v1/auth/setup', account))
	const roots = async () => (await (await apiRequest(origin, '/v1/file/roots', { cookie })).json()).data
	assert.deepEqual(await roots(), {
		roots: ['/DATA'],
		writable: ['/DATA', '/mnt/Photos'],
		mount_points: ['/DATA', '/mnt/Photos'],
	})
	assert.equal((await submit(origin, '/v1/file', { path: '/mnt/Photos/test.txt' }, cookie)).status, 200)
	assert.equal(await readFile(join(drivesDirectory, 'Photos/test.txt'), 'utf8'), '')
	await mkdir(join(drivesDirectory, 'Music'))
	assert.deepEqual((await roots()).mount_points, ['/DATA', '/mnt/Music', '/mnt/Photos'])
})
