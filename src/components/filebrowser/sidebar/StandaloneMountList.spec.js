// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import StandaloneMountList from './StandaloneMountList.vue'

afterEach(() => localStorage.clear())

it('reorders mounts independently of pins, restores their order, and opens them', async () => {
	const pinOrderKey = 'casaos-files-sidebar-order'
	const mountOrderKey = 'casaos-files-mount-order'
	localStorage.setItem(pinOrderKey, JSON.stringify(['/DATA/Documents']))
	localStorage.setItem(mountOrderKey, JSON.stringify(['/DATA/Offline', '/DATA', '/DATA/Archive']))
	const getFileList = vi.fn()
	const options = {
		props: { paths: ['/DATA', '/DATA/Archive'], isActive: true },
		global: {
			provide: { filePanel: { getFileList, rootPath: '/DATA' } },
			mocks: { $store: { state: { currentPath: '/DATA' } }, $t: text => text },
			stubs: { BIcon: true },
		},
	}
	const wrapper = mount(StandaloneMountList, options)

	expect(wrapper.findAll('.mount-point').map(row => row.text())).toEqual(['DATA', 'Archive'])
	expect(wrapper.findAll('b-icon-stub').map(icon => icon.attributes('icon'))).toEqual(['storage-other', 'storage-other'])
	await wrapper.get('.mount-point').trigger('keydown.down', { key: 'ArrowDown', altKey: true })
	expect(wrapper.findAll('.mount-point').map(row => row.text())).toEqual(['Archive', 'DATA'])
	await wrapper.get('.mount-point').trigger('keydown.enter', { key: 'Enter' })
	expect(getFileList).toHaveBeenCalledWith('/DATA/Archive')
	expect(JSON.parse(localStorage.getItem(pinOrderKey))).toEqual(['/DATA/Documents'])
	wrapper.unmount()

	const reopened = mount(StandaloneMountList, {
		...options,
		props: { ...options.props, paths: [...options.props.paths, '/DATA/Offline'] },
	})
	expect(reopened.findAll('.mount-point').map(row => row.text())).toEqual(['Offline', 'Archive', 'DATA'])
	reopened.unmount()
})

it('offers removal only on SMB drives and refreshes the mount list after unmounting', async (t) => {
	const drive = { name: 'Time Capsule', path: '/DATA/SMB Drives/Time Capsule' }
	const disconnectSmbDrive = vi.fn().mockResolvedValue({
		data: { success: 200, data: [] },
	})
	const open = vi.fn()
	const close = vi.fn()
	const wrapper = mount(StandaloneMountList, {
		props: {
			paths: ['/DATA', drive.path],
			smbDrives: [drive],
		},
		global: {
			provide: {
				filePanel: { rootPath: '/DATA' },
			},
			mocks: {
				$t: key => key,
				$api: {
					file: { disconnectSmbDrive },
				},
			},
			stubs: {
				BIcon: true,
				SidebarContextMenu: {
					props: ['action'],
					methods: { open, close },
					template: '<button type="button" @click="$emit(\'select\')">{{ action }}</button>',
				},
			},
		},
	})
	t.onTestFinished(() => wrapper.unmount())
	const [local, smb] = wrapper.findAll('.mount-point')
	await local.trigger('contextmenu')
	expect(open).not.toHaveBeenCalled()
	await smb.trigger('contextmenu')
	expect(open).toHaveBeenCalledOnce()
	expect(wrapper.get('button').text()).toBe('Remove mount')
	await wrapper.get('button').trigger('click')
	await flushPromises()
	expect(disconnectSmbDrive).toHaveBeenCalledExactlyOnceWith('Time Capsule')
	expect(wrapper.emitted('smb-change')).toHaveLength(1)
	expect(wrapper.emitted('smb-change')[0][0]).toEqual([])
})
