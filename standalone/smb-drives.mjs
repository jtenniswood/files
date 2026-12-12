import { Buffer } from 'node:buffer'
import { createConnection } from 'node:net'
import { mountEntries } from './mount-info.mjs'

export const smbFolder = 'SMB Drives'
export const smbRequestLimit = 8192

const driveName = /^[a-z\d][\w -]{0,63}$/i
// CIFS option and UNC fields cannot contain control characters.
// eslint-disable-next-line no-control-regex
const control = /[\u0000-\u001F\u007F]/u
const hostName = /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)*[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.?$/i

export const smbErrors = {
	invalidName: [400, 'Enter a drive name using letters, numbers, spaces, hyphens or underscores.'],
	invalidAddress: [400, 'Enter an SMB share address such as smb://nas.local/Media.'],
	invalidCredentials: [400, 'Check the SMB username, password and domain.'],
	nameInUse: [409, 'A drive with that name is already connected.'],
	busy: [409, 'Another SMB drive operation is in progress. Try again shortly.'],
	mountFailed: [502, 'Could not connect. Check the share address, credentials and SMB3 support.'],
	unmountFailed: [409, 'Could not disconnect the drive. Close any open files and try again.'],
	unavailable: [503, 'The SMB mount service is unavailable. Check the Files host configuration.'],
}

export function smbDriveName(value) {
	const name = typeof value === 'string'
		? value.trim()
		: ''
	return driveName.test(name)
		? name
		: ''
}

export function smbRequest(action, body) {
	const name = smbDriveName(body?.name)
	if (!name)
		return { error: 'invalidName' }
	if (action === 'unmount')
		return { action, name }
	if (action !== 'mount')
		return { error: 'invalidAddress' }

	const address = typeof body.address === 'string'
		? body.address.trim()
		: ''
	const match = /^smb:\/\/([^/]+)\/([^/]+)\/?$/i.exec(address)
	if (!match || match[1].length > 253 || !hostName.test(match[1]))
		return { error: 'invalidAddress' }
	let share
	try {
		share = decodeURIComponent(match[2])
	} catch {
		return { error: 'invalidAddress' }
	}
	if (share.length > 80 || !share.trim() || /^\.{1,2}$/.test(share) || (/[/\\,:?#@]/.test(share) || control.test(share)))
		return { error: 'invalidAddress' }

	const { username = '', password = '', domain = '' } = body
	if ([username, domain].some(value => typeof value !== 'string' || value.length > 128 || /[,/%\\]/.test(value) || control.test(value))
		|| typeof password !== 'string' || password.length > 512 || password.includes('\0')
		|| (!username && (password || domain))) {
		return { error: 'invalidCredentials' }
	}

	return {
		action,
		name,
		address,
		source: `//${match[1]}/${share}`,
		username,
		password,
		domain,
	}
}

export function smbMountEntries(mountInfo, directory) {
	const prefix = `${directory}/`
	const mounts = new Map()
	for (const { path, type, source } of mountEntries(mountInfo)) {
		const name = path.startsWith(prefix) && path.slice(prefix.length)
		if (name && driveName.test(name) && (type === 'cifs' || type === 'smb3'))
			mounts.set(name, source)
	}
	return Array.from(mounts.keys()).sort().map(name => ({
		name,
		source: mounts.get(name),
	}))
}

export function smbNames(mountInfo, directory) {
	return smbMountEntries(mountInfo, directory).map(({ name }) => name)
}

export function callSmbHost(path, request) {
	return new Promise((resolve) => {
		const socket = createConnection(path)
		let result = ''
		const fail = () => {
			resolve('unavailable')
			socket.destroy()
		}
		socket.setEncoding('utf8')
		socket.setTimeout(40_000, fail)
		socket.on('error', fail)
		socket.on('data', (chunk) => {
			result += chunk
			if (Buffer.byteLength(result) > 128)
				fail()
		})
		socket.once('end', () => {
			if (result === 'ok') {
				resolve(null)
			} else {
				resolve(Object.hasOwn(smbErrors, result)
					? result
					: 'unavailable')
			}
		})
		socket.end(JSON.stringify(request))
	})
}
