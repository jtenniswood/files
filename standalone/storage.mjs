import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { constants, createWriteStream } from 'node:fs'
import { access, chmod, cp, link, lstat, mkdir, mkdtemp, open, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { platform } from 'node:process'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { mountEntries } from './mount-info.mjs'
import { smbDriveName, smbErrors, smbMountEntries, smbNames, smbPath } from './smb-drives.mjs'
import { createChangeQueue, readState, writeState } from './state.mjs'

const defaultRootPath = '/DATA'
export const drivesPath = '/mnt'
const stateName = '.files-state'
const listingBatchSize = 16

export class RequestError extends Error {
	constructor(status, message) {
		super(message)
		this.status = status
	}
}

async function withPermissionMessage(operation, action, guidance) {
	try {
		return await operation()
	} catch (error) {
		if (error.code === 'EROFS')
			throw new RequestError(403, `Files could not ${action()} because the filesystem is read-only.`)
		if (error.code === 'EACCES' || error.code === 'EPERM')
			throw new RequestError(403, `Files could not ${action()}. ${guidance}`)
		throw error
	}
}

function validShortcuts(items) {
	return Array.isArray(items) && items.every(item => typeof item?.name === 'string' && typeof item.path === 'string')
}

function invalidPart(part) {
	return !part || part === '.' || part === '..' || /[\p{Cc}\\]/u.test(part) || Buffer.byteLength(part) > 255
}

function partsOf(path, rootPath) {
	const base = typeof path === 'string' && [rootPath, smbPath, drivesPath].find(root => path === root || path.startsWith(`${root}/`))
	if (!base)
		throw new RequestError(403, 'Choose a path inside Files.')
	const parts = path === base
		? []
		: path.slice(base.length + 1).split('/')
	if (parts.some(invalidPart) || (base === rootPath && parts[0]?.toLowerCase() === stateName))
		throw new RequestError(400, 'Invalid file path.')
	return { base, parts }
}

function isSupported(stat) {
	return stat.isFile() || stat.isDirectory()
}

export function mountedPaths(mountInfo, root, mountPoints, base = defaultRootPath) {
	const prefix = root + sep
	const paths = new Set()
	for (const { path: mountPoint } of mountEntries(mountInfo)) {
		if (mountPoint?.startsWith(prefix) && (mountPoints === undefined || mountPoints.includes(mountPoint)))
			paths.add(base + mountPoint.slice(root.length))
		else if (mountPoint === root && mountPoints !== undefined)
			paths.add(base)
	}
	return [...paths].sort()
}

async function optionalStat(path) {
	try {
		return await lstat(path)
	} catch (error) {
		if (error.code !== 'ENOENT')
			throw error
	}
}

function fileDescription(path, stat) {
	return {
		name: basename(path),
		path,
		is_dir: stat.isDirectory(),
		size: stat.size,
		date: stat.mtime.toISOString(),
		write: true,
		extensions: null,
	}
}

// Check the same file identity and revision on read and save, without
// exposing host paths or reading the entire document twice. Renaming the
// staged file into place changes ctime, so it is deliberately excluded.
export function fileVersion({ dev, ino, birthtimeMs, mtimeMs, size }) {
	return createHash('sha256').update([dev, ino, birthtimeMs, mtimeMs, size].join(':')).digest('hex')
}

function checkVersion(stat, expected) {
	if (expected !== undefined && expected !== fileVersion(stat))
		throw new RequestError(409, 'This file changed since you opened it. Copy your edits before reopening the file.')
}

function hasSelectedAncestor(path, selected) {
	for (let parent = dirname(path); parent !== sep; parent = dirname(parent)) {
		if (selected.has(parent))
			return true
	}
	return false
}

async function readMountInfo() {
	return platform === 'linux'
		? readFile('/proc/self/mountinfo', 'utf8')
		: ''
}

export async function openStorage(directory, mountPoints, getMountInfo = readMountInfo, smbDirectory, drivesDirectory, rootPath = defaultRootPath) {
	if (typeof rootPath !== 'string' || !rootPath.startsWith('/') || rootPath.slice(1).includes('/') || invalidPart(rootPath.slice(1)))
		throw new Error('FILES_ROOT must be a top-level path such as /Storage.')
	if (rootPath === smbPath || rootPath === drivesPath)
		throw new Error('FILES_ROOT cannot use /smb or /mnt, which are reserved for drives.')
	if (mountPoints !== undefined && (!Array.isArray(mountPoints) || mountPoints.some(path => typeof path !== 'string' || !isAbsolute(path))))
		throw new Error('FILES_MOUNT_POINTS must be a JSON array of absolute container paths.')
	await mkdir(directory, { recursive: true, mode: 0o700 })
	const root = await realpath(directory)
	if (root === sep)
		throw new Error('FILES_DIRECTORY must be a dedicated directory.')
	await access(root, constants.R_OK | constants.W_OK | constants.X_OK)
	const state = join(root, stateName)
	try {
		await mkdir(state, { mode: 0o700 })
	} catch (error) {
		if (error.code !== 'EEXIST')
			throw error
	}
	const stateStat = await lstat(state)
	if (!stateStat.isDirectory() || await realpath(state) !== state)
		throw new Error('The file browser state directory must be a regular directory.')
	await chmod(state, 0o700)
	for (const name of await readdir(state)) {
		// A process that stopped mid-upload can leave an uncommitted staging directory.
		if (name.startsWith('temp-'))
			await rm(join(state, name), { recursive: true, force: true })
	}

	const drives = drivesDirectory && await realpath(drivesDirectory)
	if (drives && (drives === sep || drives === root || drives.startsWith(root + sep) || root.startsWith(drives + sep)))
		throw new Error('Use separate directories for the Files root and host drives.')

	// Docker may expose DATA again through a parent bind mount. Keep its
	// private state out of listings, direct requests and recursive operations.
	function isPrivate(stat) {
		return stat.dev === stateStat.dev && stat.ino === stateStat.ino
	}

	async function inspectTree(path) {
		const stat = await lstat(path)
		if (isPrivate(stat))
			throw new RequestError(403, 'This folder contains private Files settings.')
		if (!isSupported(stat))
			throw new RequestError(403, 'This folder contains a symbolic link or special file.')
		if (stat.isDirectory()) {
			for (const name of await readdir(path))
				await inspectTree(join(path, name))
		}
	}

	const directories = new Map([
		[rootPath, root],
		[smbPath, smbDirectory],
		[drivesPath, drives],
	])

	const activeStages = new Set()

	async function locate(path, { requireEntry = true, allowRoot = true } = {}) {
		const { base, parts } = partsOf(path, rootPath)
		const directory = directories.get(base)
		if (!directory)
			throw new RequestError(403, 'This storage location is disabled on this Files host.')
		if (!allowRoot && (!parts.length || (base === drivesPath && parts.length === 1)))
			throw new RequestError(403, 'A storage root cannot be changed.')
		if (base === smbPath && parts.length && !(await mountedSmbNames()).includes(parts[0]))
			throw new RequestError(404, 'The SMB drive is not mounted.')
		let target = directory
		let stat
		for (const [index, part] of parts.entries()) {
			target = join(target, part)
			if (activeStages.has(target))
				throw new RequestError(409, 'A file operation is in progress.')
			stat = await optionalStat(target)
			if (!stat && (requireEntry || index < parts.length - 1))
				throw new RequestError(404, 'The file or folder was not found.')
			if (base === drivesPath && index === 0 && !stat?.isDirectory())
				throw new RequestError(404, 'Drive not found.')
			if (stat && (isPrivate(stat) || !isSupported(stat) || (index < parts.length - 1 && !stat.isDirectory())))
				throw new RequestError(403, 'Symbolic links and special files are outside the file browser.')
		}
		if (stat && await realpath(target) !== target)
			throw new RequestError(403, 'Use the exact spelling shown in the file browser.')
		return {
			target,
			stat: parts.length
				? stat
				: await lstat(directory),
			directory,
		}
	}

	async function describeChild(target, path, name) {
		// locate() has already validated the parent. Only the new component needs checking.
		if (invalidPart(name) || (target === root && name.toLowerCase() === stateName) || activeStages.has(join(target, name)))
			return
		let child
		try {
			child = await optionalStat(join(target, name))
		} catch (error) {
			if (error.code === 'EACCES' || error.code === 'EPERM')
				return
			throw error
		}
		if (!child || isPrivate(child) || !isSupported(child))
			return
		return fileDescription(`${path}/${name}`, child)
	}

	async function hostDrives() {
		if (!drives)
			return []
		const entries = []
		for (const name of (await readdir(drives).catch(() => [])).sort()) {
			try {
				const path = `${drivesPath}/${name}`
				const { target, stat } = await locate(path)
				await access(target, constants.R_OK | constants.X_OK)
				entries.push(fileDescription(path, stat))
			} catch {
				// Skip unavailable drives, invalid names and symbolic links.
			}
		}
		return entries
	}

	async function list(path) {
		if (drives && path === drivesPath)
			return { content: await hostDrives() }
		const { target, stat } = await locate(path)
		if (!stat.isDirectory())
			throw new RequestError(400, 'Choose a folder.')
		const names = path === smbPath
			? await mountedSmbNames()
			: await readdir(target)
		const content = []
		// Bound outstanding filesystem work and keep readdir order, even on slow mounts.
		for (let i = 0; i < names.length; i += listingBatchSize) {
			const batch = names.slice(i, i + listingBatchSize)
			const entries = await Promise.all(batch.map(name => describeChild(target, path, name)))
			content.push(...entries.filter(Boolean))
		}
		return { content }
	}

	async function mounts() {
		// Docker's root bind can inherit host mounts. Only list additional destinations declared by the operator.
		const mountInfo = await getMountInfo().catch(() => '')
		const paths = mountPoints === undefined
			? [rootPath]
			: []
		for (const path of mountedPaths(mountInfo, root, mountPoints, rootPath)) {
			try {
				const { target, stat } = await locate(path)
				if (stat.isDirectory()) {
					await access(target, constants.R_OK | constants.X_OK)
					paths.push(path)
				}
			} catch {
				// A mount can disappear while the list is being read.
			}
		}
		return [
			...paths,
			...(await hostDrives()).map(entry => entry.path),
		]
	}

	async function mountedSmbNames() {
		return smbNames(await getMountInfo(), smbDirectory)
	}

	const smbLabelsFile = join(state, 'smb-mount-labels.json')
	const changeSmbLabels = createChangeQueue()

	function describeSmbMounts(mounts, labels) {
		return mounts.map(({ name, source }) => {
			const displayName = smbDriveName(labels?.[JSON.stringify([name, source])])
			return {
				name,
				path: `${smbPath}/${name}`,
				...(displayName && { displayName }),
			}
		})
	}

	async function smbMounts() {
		const mounts = smbMountEntries(await getMountInfo(), smbDirectory)
		const labels = await readState(smbLabelsFile, { missing: {}, label: 'SMB mount labels' }).catch(() => ({}))
		return describeSmbMounts(mounts, labels)
	}

	function renameSmbMount({ name, displayName } = {}) {
		const label = smbDriveName(displayName)
		if (!label)
			throw new RequestError(...smbErrors.invalidName)
		return changeSmbLabels(async () => {
			const mounts = smbMountEntries(await getMountInfo(), smbDirectory)
			const mount = mounts.find(entry => entry.name === name)
			if (!mount)
				throw new RequestError(404, 'The SMB drive is no longer mounted.')
			const labels = await readState(smbLabelsFile, { missing: {}, label: 'SMB mount labels' })
			const key = JSON.stringify([name, mount.source])
			if (label === name)
				delete labels[key]
			else
				labels[key] = label
			await writeState(smbLabelsFile, labels)
			return describeSmbMounts(mounts, labels)
		})
	}

	async function openFile(path) {
		const { target, stat } = await locate(path)
		if (!stat.isFile())
			throw new RequestError(400, 'Choose a regular file.')
		return open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
	}

	async function newEntry(path) {
		const { target, stat } = await locate(path, { requireEntry: false, allowRoot: false })
		if (stat)
			throw new RequestError(409, 'A file or folder already has that name.')
		return target
	}

	const change = createChangeQueue()

	// Keep uploads private until the entire request is received. Files that
	// need a final rename must be staged on the destination mount.
	async function staged(operation, destination) {
		const prefix = destination
			? join(dirname(destination), '.files-temp-')
			: join(state, 'temp-')
		const directory = await mkdtemp(prefix)
		activeStages.add(directory)
		try {
			return await operation(join(directory, 'data'))
		} finally {
			try {
				await rm(directory, { recursive: true, force: true })
			} finally {
				activeStages.delete(directory)
			}
		}
	}

	async function publishUpload(temporary, destination) {
		try {
			await link(temporary, destination)
		} catch (error) {
			if (error.code !== 'EXDEV')
				throw error
			// link cannot cross mounts. Keep its no-overwrite guarantee when
			// publishing the complete local copy, even if a host file appeared.
			await staged(async (local) => {
				await cp(temporary, local, { force: false, errorOnExist: true })
				await link(local, destination)
			}, destination)
		}
	}

	async function copyEntry(source, destination, preserveTimestamps = false) {
		await staged(async (temporary) => {
			await cp(source, temporary, {
				recursive: true,
				force: false,
				errorOnExist: true,
				preserveTimestamps,
			})
			if (await optionalStat(destination))
				throw new RequestError(409, 'A file or folder already has that name.')
			await rename(temporary, destination)
		}, destination)
	}

	async function upload(path, relativePath, request, maxBytes) {
		if (typeof relativePath !== 'string' || !relativePath)
			throw new RequestError(400, 'The upload is missing a file name.')
		const { base, parts } = partsOf(`${path}/${relativePath}`, rootPath)
		await staged(async (temporary) => {
			let bytes = 0
			const limit = new Transform({
				transform(chunk, encoding, callback) {
					bytes += chunk.length
					if (bytes > maxBytes)
						return callback(new RequestError(413, 'The upload exceeds the size limit.'))
					callback(null, chunk)
				},
			})
			// Keep the HTTP response available for a JSON error if the upload exceeds the limit.
			request.pipe(limit)
			const abort = () => limit.destroy(new Error('Upload interrupted.'))
			request.once('aborted', abort)
			try {
				await pipeline(limit, createWriteStream(temporary, { flags: 'wx', mode: 0o600 }))
			} finally {
				request.removeListener('aborted', abort)
				request.unpipe(limit)
			}
			await change(async () => {
				const { stat } = await locate(path)
				if (!stat.isDirectory())
					throw new RequestError(400, 'Choose a folder.')
				const parentDepth = partsOf(path, rootPath).parts.length
				for (let length = parentDepth + 1; length < parts.length; length++) {
					const parent = `${base}/${parts.slice(0, length).join('/')}`
					const entry = await locate(parent, { requireEntry: false, allowRoot: false })
					if (!entry.stat)
						await mkdir(entry.target)
					else if (!entry.stat.isDirectory())
						throw new RequestError(409, 'A file already has the name of an upload folder.')
				}
				await publishUpload(temporary, await newEntry(`${base}/${parts.join('/')}`))
			})
		})
	}

	// The sidebar hides inherited mounts, but recursive removal must protect them too.
	async function checkMounts(paths) {
		const info = await getMountInfo().catch(() => {
			throw new RequestError(503, 'Files could not check mount points. Try again before moving or deleting files.')
		})
		const selected = new Set(paths)
		const mounts = mountedPaths(info, root, undefined, rootPath)
		if (drives)
			mounts.push(...mountedPaths(info, drives, undefined, drivesPath))
		if (smbDirectory)
			mounts.push(...mountedPaths(info, smbDirectory, undefined, smbPath))
		for (const mount of mounts) {
			if (selected.has(mount) || hasSelectedAncestor(mount, selected))
				throw new RequestError(409, 'A mount point or a folder containing one cannot be moved or deleted.')
		}
	}

	async function moveEntry(target, newPath) {
		try {
			await rename(target, newPath)
			return
		} catch (error) {
			if (error.code !== 'EXDEV')
				throw error
		}

		await access(dirname(target), constants.W_OK | constants.X_OK)
		await inspectTree(target)
		await copyEntry(target, newPath, true)
		await rm(target, { recursive: true })
	}

	async function batchTask({ type, item, to }) {
		if (!['copy', 'move'].includes(type) || !Array.isArray(item) || !item.length)
			throw new RequestError(400, 'Choose files to copy or move.')
		const destination = await locate(to)
		if (!destination.stat.isDirectory())
			throw new RequestError(400, 'Choose a destination folder.')
		const entries = []
		const targets = new Set()
		for (const entry of item) {
			const { target } = await locate(entry?.from, { allowRoot: false })
			const newPath = await newEntry(`${to}/${basename(target)}`)
			if (targets.has(newPath) || newPath.startsWith(`${target}${sep}`))
				throw new RequestError(409, 'The selection conflicts with the destination folder.')
			targets.add(newPath)
			entries.push({ target, newPath })
		}
		if (type === 'move') {
			const sources = new Set(item.map(entry => entry.from))
			for (const source of sources) {
				if (hasSelectedAncestor(source, sources))
					throw new RequestError(409, 'Choose either the folder or its contents to move.')
			}
			await checkMounts(sources)
		}
		// Reject unsupported contents before copying any earlier selection.
		if (type === 'copy') {
			for (const { target } of entries)
				await inspectTree(target)
		}
		for (const { target, newPath } of entries) {
			if (type === 'move')
				await moveEntry(target, newPath)
			else
				await copyEntry(target, newPath)
		}
	}

	async function remove(paths) {
		if (!Array.isArray(paths) || !paths.length)
			throw new RequestError(400, 'Choose files to delete.')
		const entries = []
		for (const path of new Set(paths)) {
			const { target } = await locate(path, { allowRoot: false })
			entries.push(target)
		}
		await checkMounts(paths)
		for (const target of entries)
			await rm(target, { recursive: true, force: true })
	}

	const shortcutFile = join(state, 'shortcuts.json')
	// Keep the original on-disk prefix so existing stars survive a root change.
	function rebaseShortcuts(items, from, to) {
		return items.map(item => item.path === from || item.path.startsWith(`${from}/`)
			? { ...item, path: to + item.path.slice(from.length) }
			: item)
	}
	return {
		root,
		rootPath,
		state,
		list,
		mounts,
		smbMounts,
		renameSmbMount,
		openFile,
		upload,
		async archivePaths(paths) {
			if (!paths.length)
				throw new RequestError(400, 'Choose files to download.')
			const entries = new Map()
			for (const path of new Set(paths)) {
				const { target, directory } = await locate(path, { allowRoot: false })
				await inspectTree(target)
				if (!entries.has(directory))
					entries.set(directory, [])
				entries.get(directory).push(relative(directory, target))
			}
			return entries
		},
		create: (path, folder) => change(() => withPermissionMessage(
			async () => {
				const target = await newEntry(path)
				if (folder)
					await mkdir(target)
				else
					await writeFile(target, '', { flag: 'wx' })
			},
			() => `create a ${folder ? 'folder' : 'file'} in “${dirname(path)}”`,
			'Check that the Files service account has write access to this folder on the server.',
		)),
		rename: (oldPath, newPath) => change(async () => {
			const { target } = await locate(oldPath, { allowRoot: false })
			const destination = await newEntry(newPath)
			if (dirname(target) !== dirname(destination))
				throw new RequestError(400, 'A rename must stay in the same folder.')
			await checkMounts([oldPath])
			await rename(target, destination)
		}),
		update: (path, content, version) => change(async () => {
			if (typeof content !== 'string')
				throw new RequestError(400, 'The file content must be text.')
			const { target, stat } = await locate(path, { allowRoot: false })
			if (!stat.isFile())
				throw new RequestError(400, 'Choose a regular file.')
			checkVersion(stat, version)
			return staged(async (temporary) => {
				await writeFile(temporary, content, { mode: stat.mode & 0o777, flag: 'wx', flush: true })
				await chmod(temporary, stat.mode & 0o777)
				const next = fileVersion(await lstat(temporary))
				// A separate host program can also write during staging.
				checkVersion(await lstat(target), fileVersion(stat))
				await rename(temporary, target)
				return next
			}, target)
		}),
		batchTask: task => change(() => withPermissionMessage(
			() => batchTask(task),
			() => `${task.type} the selection to “${task.to}”`,
			task.type === 'move'
				? 'Check that the Files service account has write access to the source and destination folders on the server.'
				: 'Check that the Files service account can read the source and write to the destination folder on the server.',
		)),
		remove: paths => change(() => remove(paths)),
		shortcuts: async () => {
			const items = await readState(shortcutFile, { missing: [], label: 'shortcuts' })
			if (!validShortcuts(items))
				throw new RequestError(500, 'Files could not read starred items. Check shortcuts.json in .files-state.')
			return rebaseShortcuts(items, defaultRootPath, rootPath)
		},
		setShortcuts: items => change(async () => {
			if (!validShortcuts(items))
				throw new RequestError(400, 'Invalid starred files.')
			await writeState(shortcutFile, rebaseShortcuts(items, rootPath, defaultRootPath))
			return items
		}),
	}
}
