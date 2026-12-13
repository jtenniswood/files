// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { createStore } from 'vuex'
import mutations from '@/store/mutations'
import { savedSidebarNames } from '@/store/state'
import TreeList from './TreeList.vue'

afterEach(() => localStorage.clear())

it('renames a pinned folder in the sidebar while opening its original path', async () => {
	const folder = { name: 'Archive', path: '/DATA/Archive', type: 'folder' }
	const otherFolder = { ...folder, path: '/DATA/Work/Archive' }
	const prompt = vi.fn()
	const getFileList = vi.fn()
	const openSidebar = async () => {
		const store = createStore({
			state: {
				currentPath: '/DATA',
				shortcutData: [folder, otherFolder],
				sidebarNames: savedSidebarNames(),
			},
			mutations,
			actions: {
				GET_SHORTCUT_DATA: vi.fn(),
			},
		})
		const getList = vi.fn(async path => ({
			data: {
				data: {
					content: [
						{ path: `${path}/Archive`, is_dir: true },
					],
				},
			},
		}))
		const wrapper = mount(TreeList, {
			global: {
				plugins: [store],
				provide: {
					filePanel: {
						rootPath: '/DATA',
						fileRootReady: true,
						standaloneMountPoints: [],
						getFileList,
					},
				},
				mocks: {
					$t: key => key,
					$standaloneFiles: true,
					$EventBus: {
						$on: vi.fn(),
						$off: vi.fn(),
					},
					$buefy: {
						dialog: { prompt },
					},
					$api: {
						folder: { getList },
					},
				},
			},
		})
		await flushPromises()
		return { store, wrapper }
	}
	async function rename(wrapper) {
		await wrapper.get('[role="link"]').trigger('contextmenu')
		const actions = wrapper.findAll('[role="menuitem"]')
		expect(actions.map(action => action.text())).toEqual(['Rename in sidebar', 'Unpin'])
		await actions[0].trigger('click')
		return prompt.mock.lastCall[0]
	}

	const { store, wrapper } = await openSidebar()
	const dialog = await rename(wrapper)
	expect(dialog.inputAttrs).toMatchObject({ value: 'Archive', required: false })
	await dialog.onConfirm('  Backups  ')
	expect(wrapper.findAll('.list-item').map(row => row.text())).toEqual(['Backups', 'Archive'])
	expect(store.state.shortcutData).toEqual([folder, otherFolder])
	await wrapper.get('.list-item').trigger('click')
	expect(getFileList).toHaveBeenCalledExactlyOnceWith(folder.path)
	wrapper.unmount()

	const { wrapper: reopened } = await openSidebar()
	const reset = await rename(reopened)
	expect(reset.inputAttrs.value).toBe('Backups')
	await reset.onConfirm('')
	expect(reopened.get('.list-item').text()).toBe('Archive')
	expect(savedSidebarNames()).toEqual({})
	reopened.unmount()
})
