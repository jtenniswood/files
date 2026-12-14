// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import FileBreadcrumb from './FileBreadcrumb.vue'

it('keeps the open breadcrumb in sync with drive names and navigates by path', async (t) => {
	const drive = { path: '/smb/Archive', name: 'Archive' }
	const state = reactive({
		currentPath: '/DATA',
		sidebarNames: { '/DATA': 'Data', '/DATA/Documents': 'Pinned docs' },
	})
	const filePanel = reactive({
		standaloneMountPoints: ['/DATA', drive.path],
		smbDrives: [drive],
		getFileList: vi.fn(),
	})
	const container = document.body.appendChild(document.createElement('div'))
	container.id = 'bread-container'
	const wrapper = mount(FileBreadcrumb, {
		attachTo: container,
		global: {
			plugins: [Buefy],
			provide: { filePanel },
			mocks: {
				$standaloneFiles: true,
				$store: { state },
			},
		},
	})
	t.onTestFinished(() => {
		wrapper.unmount()
		container.remove()
	})
	const breadcrumbs = () => wrapper.get('nav:not(.shadow)').findAll('li a')
	const labels = () => breadcrumbs().map(item => item.text())
	expect(labels()).toEqual(['Data'])

	state.currentPath = '/DATA/Documents'
	await nextTick()
	expect(labels()).toEqual(['Data', 'Documents'])
	state.sidebarNames['/DATA'] = 'Main drive'
	await nextTick()
	expect(labels()).toEqual(['Main drive', 'Documents'])
	await breadcrumbs()[0].trigger('click')
	expect(filePanel.getFileList).toHaveBeenLastCalledWith('/DATA')
	delete state.sidebarNames['/DATA']
	await nextTick()
	expect(labels()).toEqual(['DATA', 'Documents'])

	state.currentPath = '/smb/Archive/Documents'
	await nextTick()
	expect(labels()).toEqual(['smb', 'Archive', 'Documents'])
	filePanel.smbDrives = [
		{ ...drive, displayName: 'Backups' },
	]
	await nextTick()
	expect(labels()).toEqual(['smb', 'Backups', 'Documents'])
	await breadcrumbs()[1].trigger('click')
	expect(filePanel.getFileList).toHaveBeenLastCalledWith(drive.path)
})
