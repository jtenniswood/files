import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { lstat, mkdir, readFile, rmdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { mountEntries } from './mount-info.mjs'
import { smbNames, smbRequest, smbRequestLimit } from './smb-drives.mjs'

const run = promisify(execFile)
const mount = '/usr/bin/mount'
const unmount = '/usr/bin/umount'
const readMountInfo = () => readFile('/proc/self/mountinfo', 'utf8')

export function manageSmbMounts({
	directory,
	stagingDirectory,
	uid,
	gid,
	command = run,
	mountInfo = readMountInfo,
}) {
	const stage = join(stagingDirectory, 'share')
	const detach = (target, timeout = 30_000) => command(unmount, [
		'--no-canonicalize',
		'--',
		target,
	], { timeout })
	let busy = false
	return async (body) => {
		const request = smbRequest(body?.action, body)
		if (request.error)
			return request.error
		if (busy)
			return 'busy'
		busy = true
		try {
			const { action, name, source, username, password, domain } = request
			const target = join(directory, name)
			const info = await mountInfo()
			const drives = smbNames(info, directory)
			if (action === 'unmount') {
				if (!drives.includes(name))
					return null
				try {
					await detach(target)
				} catch {
					return 'unmountFailed'
				}
				await rmdir(target).catch(() => {})
				return null
			}

			const mounted = new Set(Array.from(mountEntries(info), entry => entry.path))
			if (mounted.has(target))
				return 'nameInUse'
			if (mounted.has(stage))
				await detach(stage, 2000)
			await mkdir(stage, { recursive: true, mode: 0o700 })
			await mkdir(target, { mode: 0 }).catch((error) => {
				if (error.code !== 'EEXIST')
					throw error
			})
			const stub = await lstat(target)
			if (!stub.isDirectory() || stub.uid !== process.getuid() || (stub.mode & 0o777) !== 0)
				return 'nameInUse'
			const options = [
				'vers=3',
				'port=445',
				'nosuid',
				'nodev',
				'noexec',
				'nounix',
				'nodfs',
				`uid=${uid}`,
				`gid=${gid}`,
				'forceuid',
				'forcegid',
				'file_mode=0600',
				'dir_mode=0700',
			]
			if (username) {
				options.push(`username=${username}`)
				if (domain)
					options.push(`domain=${domain}`)
			} else {
				options.push('guest')
			}
			try {
				await command('/usr/sbin/mount.cifs', [
					source,
					stage,
					'-o',
					options.join(','),
				], {
					env: { PATH: '/usr/sbin:/usr/bin:/sbin:/bin', PASSWD: password },
					timeout: 30_000,
				})
				try {
					// Set the VFS symlink restriction before publishing the mount into Files.
					await command(mount, [
						'-o',
						'remount,bind,nosuid,nodev,noexec,nosymfollow',
						stage,
					], { timeout: 2000 })
					await command(mount, ['--bind', stage, target], { timeout: 2000 })
				} finally {
					await detach(stage, 2000).catch(() => {})
				}
			} catch {
				await rmdir(target).catch(() => {})
				return 'mountFailed'
			}
			return null
		} catch {
			return 'unavailable'
		} finally {
			busy = false
		}
	}
}

export function createSmbHost(handle) {
	return createServer({ allowHalfOpen: true }, (socket) => {
		const chunks = []
		let bytes = 0
		socket.setTimeout(40_000, () => socket.destroy())
		socket.on('error', () => socket.destroy())
		socket.on('data', (chunk) => {
			bytes += chunk.length
			if (bytes > smbRequestLimit)
				socket.destroy()
			else
				chunks.push(chunk)
		})
		socket.once('end', async () => {
			try {
				const request = JSON.parse(Buffer.concat(chunks).toString('utf8'))
				socket.end(await handle(request) ?? 'ok')
			} catch {
				socket.end('unavailable')
			}
		})
	})
}

async function start() {
	const { FILES_UID: uid, FILES_GID: gid, LISTEN_FDS, LISTEN_PID } = process.env
	if (process.platform !== 'linux' || process.getuid() !== 0 || LISTEN_FDS !== '1' || Number(LISTEN_PID) !== process.pid
		|| !/^[1-9]\d{0,9}$/.test(uid) || !/^[1-9]\d{0,9}$/.test(gid)) {
		throw new Error('Start the Files SMB systemd socket and set numeric non-root FILES_UID and FILES_GID.')
	}
	const directory = '/run/files-smb-drives'
	const stagingDirectory = '/run/files-smb-stage'
	for (const path of [directory, stagingDirectory]) {
		const info = await lstat(path)
		if (!info.isDirectory() || info.uid !== 0 || (info.mode & 0o022))
			throw new Error('The SMB mount directories must be root-owned and writable only by root.')
	}
	createSmbHost(manageSmbMounts({
		directory,
		stagingDirectory,
		uid,
		gid,
	})).listen({ fd: 3 })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	start().catch((error) => {
		console.error(error.message)
		process.exitCode = 1
	})
}
