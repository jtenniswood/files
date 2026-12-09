// @vitest-environment happy-dom
import { flushPromises, shallowMount } from '@vue/test-utils'
import Buefy from 'buefy'
import { expect, it, vi } from 'vitest'
import { h } from 'vue'
import createEventBus from '@/events/eventBus'
import events from '@/events/events'
import FilePanel from './FilePanel.vue'

vi.mock('@/plugins/i18n', () => ({
	default: {
		global: {
			t: key => key,
		},
	},
}))
vi.mock('lottie-web-vue', () => ({
	default: { template: '<div/>' },
}))

function listing(path) {
	return {
		data: {
			success: 200,
			data: {
				content: [
					{
						path,
						name: path.split('/').pop(),
						is_dir: false,
					},
				],
			},
		},
	}
}

async function setup(t) {
	const bus = createEventBus()
	const state = { currentPath: '/DATA', isViewGird: true }
	const getList = vi.fn().mockResolvedValue(listing('/DATA/initial'))
	const uploader = {
		assignDrop() {},
		on() {},
		off() {},
	}
	const wrapper = shallowMount(FilePanel, {
		global: {
			plugins: [Buefy],
			stubs: {
				RouterLink: true,
				Uploader: {
					render: () => h('div'),
					data: () => ({ uploader }),
				},
			},
			mocks: {
				$t: key => key,
				$standaloneFiles: true,
				$EventBus: bus,
				$route: { path: '/files', query: {} },
				$api: {
					folder: { getList },
					file: {
						getRoots: async () => ({
							data: {
								data: {
									roots: ['/DATA'],
								},
							},
						}),
					},
				},
				$store: {
					state,
					commit(key, path) {
						if (key === 'SET_CURRENT_PATH')
							state.currentPath = path
					},
				},
			},
		},
	})
	t.onTestFinished(() => wrapper.unmount())
	await flushPromises()
	getList.mockClear()
	return {
		wrapper,
		panel: wrapper.vm,
		getList,
		bus,
	}
}

it.for(['success', 'failure'])('ignores late %s responses from the previous folder', async (result, t) => {
	const { panel, getList } = await setup(t)
	const previous = Promise.withResolvers()
	getList.mockReturnValueOnce(previous.promise).mockResolvedValueOnce(listing('/DATA/new/keep'))
	panel.getFileList('/DATA/old')
	panel.getFileList('/DATA/new')
	await flushPromises()
	if (result === 'failure')
		previous.reject(new Error('Offline'))
	else
		previous.resolve(listing('/DATA/old/stale'))
	await flushPromises()
	expect(panel.listData.map(item => item.path)).toEqual(['/DATA/new/keep'])
	expect(panel.currentPathName).toBe('new')
	expect(panel.errorMsg).toBe('')
})

it('discards the old selection immediately and keeps the loading indicator until the latest refresh settles', async (t) => {
	const { panel, getList } = await setup(t)
	panel.listData[0].isSelected = true
	panel.handleListChange(panel.listData)
	const refresh = Promise.withResolvers()
	const latest = Promise.withResolvers()
	getList.mockReturnValueOnce(refresh.promise).mockReturnValueOnce(latest.promise)
	panel.getFileList('/DATA/other')
	expect(panel.selectedArray).toEqual([])
	expect(panel.listData).toEqual([])
	panel.getFileList('/DATA/other')
	refresh.resolve(listing('/DATA/other/stale'))
	await flushPromises()
	expect(panel.isLoading).toBe(true)
	expect(panel.listData).toEqual([])
	latest.resolve(listing('/DATA/other/current'))
	await flushPromises()
	expect(panel.isLoading).toBe(false)
	expect(panel.listData[0].name).toBe('current')
})

it('stops responding to navigation events after unmount', async (t) => {
	const { wrapper, bus, getList } = await setup(t)
	bus.$emit(events.GOTO, { path: '/DATA/live' })
	expect(getList).toHaveBeenCalledOnce()
	wrapper.unmount()
	bus.$emit(events.GOTO, { path: '/DATA/closed' })
	expect(getList).toHaveBeenCalledOnce()
})

it('ignores Backspace and paste in text fields, and while Files is hidden behind Settings', async (t) => {
	const { panel, getList } = await setup(t)
	panel.getFileList('/DATA/Docs')
	await flushPromises()
	getList.mockClear()
	const paste = vi.spyOn(panel, 'paste').mockImplementation(() => {})
	const input = document.body.appendChild(document.createElement('input'))
	t.onTestFinished(() => input.remove())
	function shortcuts(target) {
		target.dispatchEvent(new KeyboardEvent('keyup', { code: 'Backspace', bubbles: true }))
		target.dispatchEvent(new Event('paste', { bubbles: true }))
	}
	shortcuts(input)
	FilePanel.deactivated.call(panel)
	shortcuts(document)
	expect(getList).not.toHaveBeenCalled()
	expect(paste).not.toHaveBeenCalled()
	FilePanel.activated.call(panel)
	shortcuts(document)
	expect(getList).toHaveBeenCalledOnce()
	expect(paste).toHaveBeenCalledOnce()
})
