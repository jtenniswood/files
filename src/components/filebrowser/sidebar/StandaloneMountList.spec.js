// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { createStore } from 'vuex'
import mutations from '@/store/mutations'
import { savedSidebarNames } from '@/store/state'
import StandaloneFilesSettings from '@/views/StandaloneFilesSettings.vue'
import StandaloneMountList from './StandaloneMountList.vue'

afterEach(() => localStorage.clear())

it('reorders mounts independently of pins, restores their order, and opens them', async () => {
	const pinOrderKey = 'casaos-files-sidebar-order'
	const mountOrderKey = 'casaos-files-mount-order'
	localStorage.setItem(pinOrderKey, JSON.stringify(['/DATA/Documents']))
	localStorage.setItem(mountOrderKey, JSON.stringify(['/DATA/Offline', '/DATA', '/DATA/Archive']))
	const getFileList = vi.fn()
	const options = {
		props: {
			paths: ['/DATA', '/DATA/Archive'],
			isActive: true,
		},
		global: {
			provide: {
				filePanel: { getFileList, rootPath: '/DATA' },
			},
			mocks: {
				$store: {
					state: { currentPath: '/DATA' },
				},
				$t: text => text,
			},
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
		props: {
			...options.props,
			paths: [...options.props.paths, '/DATA/Offline'],
		},
	})
	expect(reopened.findAll('.mount-point').map(row => row.text())).toEqual(['Offline', 'Archive', 'DATA'])
	reopened.unmount()
})

it('remembers local sidebar names by path and restores the default when cleared', async () => {
	const prompt = vi.fn()
	const getFileList = vi.fn()
	const openSidebar = () => mount(StandaloneMountList, {
		props: {
			paths: ['/DATA', '/mnt/DATA'],
		},
		global: {
			plugins: [
				createStore({
					state: {
						sidebarNames: savedSidebarNames(),
					},
					mutations,
				}),
			],
			provide: {
				filePanel: { getFileList, rootPath: '/DATA' },
			},
			mocks: {
				$t: key => key,
				$buefy: {
					dialog: { prompt },
				},
			},
			stubs: { BIcon: true },
		},
	})
	async function rename(wrapper) {
		await wrapper.get('.mount-point').trigger('contextmenu')
		await wrapper.findAll('[role="menuitem"]')[1].trigger('click')
		return prompt.mock.lastCall[0]
	}

	const sidebar = openSidebar()
	const dialog = await rename(sidebar)
	expect(dialog.inputAttrs).toMatchObject({ value: 'DATA', required: false })
	await dialog.onConfirm('  Home  ')
	expect(sidebar.findAll('.mount-point').map(row => row.text())).toEqual(['Home', 'DATA'])
	await sidebar.get('.list-item').trigger('click')
	expect(getFileList).toHaveBeenCalledWith('/DATA')
	sidebar.unmount()

	const reopened = openSidebar()
	const reset = await rename(reopened)
	expect(reset.inputAttrs.value).toBe('Home')
	await reset.onConfirm('')
	expect(reopened.get('.mount-point').text()).toBe('DATA')
	expect(savedSidebarNames()).toEqual({})
	reopened.unmount()
})

it('renames and removes SMB drives from their mount menu', async (t) => {
	const drive = { name: 'Time Capsule', path: '/smb/Time Capsule' }
	const disconnectSmbDrive = vi.fn().mockResolvedValue({
		data: { success: 200, data: [] },
	})
	const store = createStore({
		state: { hiddenDrives: [], user: {} },
		mutations,
	})
	const renamed = { ...drive, displayName: 'Backups' }
	const renameSmbDrive = vi.fn().mockResolvedValue({
		data: {
			success: 200,
			data: [renamed],
		},
	})
	const prompt = vi.fn()
	const open = vi.fn()
	const close = vi.fn()
	const wrapper = mount(StandaloneMountList, {
		props: {
			paths: ['/DATA', drive.path],
			smbDrives: [drive],
		},
		global: {
			plugins: [store],
			provide: {
				filePanel: { rootPath: '/DATA' },
			},
			mocks: {
				$t: key => key,
				$buefy: {
					dialog: { prompt },
				},
				$api: {
					file: { disconnectSmbDrive, renameSmbDrive },
				},
			},
			stubs: {
				BIcon: true,
				SidebarContextMenu: {
					props: ['actions'],
					methods: { open, close },
					template: `<div><button v-for="action in actions" :key="action.id" type="button"
						@click="$emit('select', action.id)">{{ action.label }}</button></div>`,
				},
			},
		},
	})
	t.onTestFinished(() => wrapper.unmount())
	const [local, smb] = wrapper.findAll('.mount-point')
	expect(local.get('b-icon-stub').attributes()).toMatchObject({ icon: 'storage-other', pack: 'casa' })
	expect(smb.get('b-icon-stub').attributes()).toMatchObject({ icon: 'nas', pack: 'mdi' })
	await local.trigger('contextmenu')
	expect(open).toHaveBeenCalledOnce()
	expect(wrapper.findAll('button').map(button => button.text())).toEqual(['Hide from sidebar', 'Rename mount'])
	await smb.trigger('contextmenu')
	expect(wrapper.findAll('button').map(button => button.text())).toEqual(['Hide from sidebar', 'Rename mount', 'Remove mount'])
	await wrapper.get('button').trigger('click')
	expect(disconnectSmbDrive).not.toHaveBeenCalled()
	expect(wrapper.findAll('.mount-point').map(row => row.text())).toEqual(['DATA'])
	expect(JSON.parse(localStorage.getItem('casaos-files-hidden-drives'))).toEqual([drive.path])

	const settings = mount(StandaloneFilesSettings, {
		global: {
			plugins: [store],
			mocks: {
				$route: { query: {} },
				$t: key => key,
			},
			stubs: { RouterLink: true, BSwitch: true },
		},
	})
	t.onTestFinished(() => settings.unmount())
	expect(settings.get('.drive-path').text()).toBe(drive.path)
	await settings.get('button[aria-label]').trigger('click')
	expect(wrapper.findAll('.mount-point').map(row => row.text())).toEqual(['DATA', drive.name])
	expect(JSON.parse(localStorage.getItem('casaos-files-hidden-drives'))).toEqual([])
	await wrapper.findAll('.mount-point')[1].trigger('contextmenu')
	const [, rename, remove] = wrapper.findAll('button')
	expect([
		rename.text(),
		remove.text(),
	]).toEqual(['Rename mount', 'Remove mount'])
	await rename.trigger('click')
	const dialog = prompt.mock.calls[0][0]
	expect(dialog.inputAttrs.value).toBe('Time Capsule')
	await dialog.onConfirm('Backups')
	expect(renameSmbDrive).toHaveBeenCalledExactlyOnceWith('Time Capsule', 'Backups')
	expect(wrapper.emitted('smb-change')[0][0]).toEqual([renamed])
	await wrapper.setProps({
		smbDrives: [renamed],
	})
	expect(wrapper.findAll('.mount-point')[1].text()).toBe('Backups')
	await wrapper.findAll('.mount-point')[1].trigger('contextmenu')
	await remove.trigger('click')
	await flushPromises()
	expect(disconnectSmbDrive).toHaveBeenCalledExactlyOnceWith('Time Capsule')
	expect(wrapper.emitted('smb-change')[1][0]).toEqual([])
})
