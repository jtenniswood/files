import assert from 'node:assert/strict'
import { lstat, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it, vi } from 'vitest'
import { callSmbHost, smbNames, smbRequest } from './smb-drives.mjs'
import { createSmbHost, manageSmbMounts } from './smb-host.mjs'

it('validates drive names, share roots and option delimiters', () => {
	const valid = {
		name: 'Family Photos',
		address: 'smb://nas.local/Family%20Photos',
		username: 'member',
		password: 'a,b',
	}
	assert.equal(smbRequest('mount', valid).source, '//nas.local/Family Photos')
	for (const address of [
		'nfs://nas.local/Media',
		'smb://user@nas.local/Media',
		'smb://nas.local:22/Media',
		'smb://nas.local/Media%2fsub',
		'smb://nas.local/%2e%2e',
		'smb://nas.local/Media,guest',
		'smb://nas.local/Media?guest',
	]) {
		assert.equal(smbRequest('mount', { ...valid, address }).error, 'invalidAddress')
	}
	assert.equal(smbRequest('mount', { ...valid, username: 'member,guest' }).error, 'invalidCredentials')
	assert.equal(smbRequest('unmount', { name: '../Media' }).error, 'invalidName')
})

it('reports only direct SMB mount points under the managed directory', () => {
	const info = [
		'90 89 0:90 / /data/SMB\\040Drives/Family\\040Photos rw - cifs //nas/photos rw',
		'91 89 0:91 / /data/SMB\\040Drives/Local rw - ext4 /dev/disk rw',
		'92 89 0:92 / /data/SMB\\040Drives/Family\\040Photos/Sub rw - cifs //nas/sub rw',
		'93 89 0:93 / /data/SMB\\040Drives2/Other rw - cifs //nas/other rw',
	]
	assert.deepEqual(smbNames(info.join('\n'), '/data/SMB Drives'), ['Family Photos'])
})

it('mounts and unmounts over the private socket and keeps passwords out of command arguments', async (t) => {
	const directory = await mkdtemp(join(await realpath(tmpdir()), 'smb-'))
	t.onTestFinished(() => rm(directory, { recursive: true, force: true }))
	const socket = join(directory, 's')
	const stagingDirectory = join(directory, 'staging')
	const target = join(directory, 'Media')
	const drive = {
		action: 'mount',
		name: 'Media',
		address: 'smb://nas.local/Media',
		username: 'member',
		password: 'a,b',
	}
	let info = ''
	const command = vi.fn(async (binary, args) => {
		if (binary === '/usr/bin/mount' && args[0] === '--bind')
			info = `90 89 0:90 / ${target} rw - cifs //nas/Media rw`
		if (binary === '/usr/bin/umount' && args.at(-1) === target)
			info = ''
	})
	const server = createSmbHost(manageSmbMounts({
		directory,
		stagingDirectory,
		uid: 1000,
		gid: 1000,
		command,
		mountInfo: async () => info,
	}))
	await new Promise((resolve, reject) => server.once('error', reject).listen(socket, resolve))
	t.onTestFinished(() => server.close())

	command.mockRejectedValueOnce(new Error('mount failed'))
	assert.equal(await callSmbHost(socket, drive), 'mountFailed')
	await assert.rejects(lstat(target), { code: 'ENOENT' })
	assert.equal(await callSmbHost(socket, drive), null)
	const [binary, args, options] = command.mock.calls[1]
	assert.equal(binary, '/usr/sbin/mount.cifs')
	assert.deepEqual(args.slice(0, 3), [
		'//nas.local/Media',
		join(stagingDirectory, 'share'),
		'-o',
	])
	assert.ok(args[3].includes('nosuid,nodev,noexec'))
	assert.ok(!args[3].includes(drive.password))
	assert.equal(options.env.PASSWD, drive.password)
	assert.equal(await callSmbHost(socket, drive), 'nameInUse')
	assert.equal(await callSmbHost(socket, { action: 'unmount', name: 'Media' }), null)
	assert.ok(command.mock.calls[2][1][1].includes('nosymfollow'))
	assert.deepEqual(command.mock.lastCall[1], ['--no-canonicalize', '--', target])
	await assert.rejects(lstat(target), { code: 'ENOENT' })
})
