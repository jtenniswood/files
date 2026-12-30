// @vitest-environment happy-dom
import { flushPromises, shallowMount } from '@vue/test-utils'
import Buefy from 'buefy'
import { expect, it, vi } from 'vitest'
import { h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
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

async function setup(t, { renderSidebar = false, renderContent = false, address = '/files', routeName = 'files' } = {}) {
	const bus = createEventBus()
	const router = createRouter({
		history: createMemoryHistory(),
		routes: [{ path: '/files', name: routeName, component: FilePanel }],
	})
	await router.push(address)
	const state = { currentPath: '/DATA', isViewGird: true }
	const task = vi.fn()
	const getList = vi.fn().mockResolvedValue(listing('/DATA/initial'))
	const uploader = {
		assignDrop() {},
		on() {},
		off() {},
	}
	const wrapper = shallowMount(FilePanel, {
		global: {
			plugins: [Buefy, router],
			stubs: {
				...(renderSidebar && { Teleport: false, BSidebar: { template: '<div><slot /></div>' } }),
				RouterLink: true,
				Uploader: {
					render() {
						return h('div', renderContent ? this.$slots.default?.() : undefined)
					},
					data: () => ({ uploader }),
				},
			},
			mocks: {
				$t: key => key,
				$standaloneFiles: true,
				$EventBus: bus,
				$api: {
					batch: { task },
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
						if (key === 'SET_OPERATE_OBJECT')
							state.operateObject = path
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
		task,
		state,
		getList,
		bus,
		router,
	}
}

it.for(['files', 'Files'])('reopens the last folder after refreshing the %s route', async (routeName, t) => {
	const { bus, panel, router } = await setup(t, { address: '/files?path=/DATA/Original&source=shortcut', routeName })
	expect(panel.currentPath).toBe('/DATA/Original')

	const path = '/DATA/Family Photos/2026 #1 + 2%'
	bus.$emit(events.GOTO, { path })
	await flushPromises()
	expect(router.currentRoute.value.query).toEqual({ path, source: 'shortcut' })

	const refreshed = await setup(t, { address: router.currentRoute.value.fullPath, routeName })
	expect(refreshed.panel.currentPath).toBe(path)
})

it.for(['files', 'Files'])('restores folder listings when going back and forward on the %s route', async (routeName, t) => {
	const { bus, getList, panel, router } = await setup(t, { address: '/files?source=shortcut#anchor', routeName })
	const first = '/DATA/Family Photos'
	const second = `${first}/2026`

	for (const path of [first, second]) {
		bus.$emit(events.GOTO, { path })
		await flushPromises()
	}
	panel.reload()
	await flushPromises()
	getList.mockClear()

	for (const [direction, path] of [['back', first], ['back', '/DATA'], ['forward', first], ['forward', second]]) {
		router[direction]()
		await flushPromises()
		expect(panel.currentPath).toBe(path)
		expect(router.currentRoute.value.query).toEqual({ path, source: 'shortcut' })
		expect(router.currentRoute.value.hash).toBe('#anchor')
		expect(getList).toHaveBeenCalledExactlyOnceWith(path)
		getList.mockClear()
	}
})

it('resizes the desktop sidebar, persists completed changes, and keeps the mobile drawer fixed', async (t) => {
	const key = 'files-sidebar-width'
	localStorage.setItem(key, '288')
	t.onTestFinished(() => localStorage.removeItem(key))
	const { wrapper, panel } = await setup(t, { renderSidebar: true })
	panel.viewportWidth = 1440
	await flushPromises()

	const handle = wrapper.get('[role="separator"]')
	const capture = vi.fn()
	Object.defineProperty(handle.element, 'setPointerCapture', { value: capture })
	const pointer = (type, clientX) => handle.element.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX }))
	const width = () => handle.attributes('aria-valuenow')
	expect(width()).toBe('288')
	pointer('pointerdown', 288)
	pointer('pointermove', 368)
	await flushPromises()
	expect(capture).toHaveBeenCalledWith(1)
	expect(width()).toBe('368')
	expect(localStorage.getItem(key)).toBe('288')
	pointer('pointercancel', 368)
	await flushPromises()
	expect(width()).toBe('288')

	pointer('pointerdown', 288)
	pointer('pointermove', 650)
	pointer('pointerup', 650)
	await flushPromises()
	expect(width()).toBe('480')
	expect(localStorage.getItem(key)).toBe('480')

	panel.viewportWidth = 800
	await flushPromises()
	expect(width()).toBe('400')
	expect(localStorage.getItem(key)).toBe('480')
	await handle.trigger('keydown', { key: 'ArrowLeft' })
	expect(width()).toBe('384')
	expect(localStorage.getItem(key)).toBe('384')
	await handle.trigger('keydown', { key: 'Home' })
	expect(width()).toBe('192')

	panel.isMobile = true
	await flushPromises()
	expect(document.body.querySelector('.files-sidebar-resize-edge')).toBeNull()
	expect(wrapper.find('[role="separator"]').exists()).toBe(false)
})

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

it('keeps the previous rows visible and clears selection until the latest folder request settles', async (t) => {
	const { wrapper, panel, getList } = await setup(t, { renderContent: true })
	panel.listData[0].isSelected = true
	panel.handleListChange(panel.listData)
	const refresh = Promise.withResolvers()
	const latest = Promise.withResolvers()
	getList.mockReturnValueOnce(refresh.promise).mockReturnValueOnce(latest.promise)
	panel.getFileList('/DATA/other')
	expect(panel.selectedArray).toEqual([])
	expect(panel.listData.map(item => ({ name: item.name, selected: item.isSelected }))).toEqual([{ name: 'initial', selected: false }])
	expect(panel.listedPath).toBe('/DATA')
	panel.getFileList('/DATA/other')
	refresh.resolve(listing('/DATA/other/stale'))
	await flushPromises()
	expect(panel.isLoading).toBe(true)
	expect(panel.listData[0].name).toBe('initial')
	expect(wrapper.get('#dropTarget').attributes()).toHaveProperty('inert')
	expect(wrapper.get('.content').attributes('aria-busy')).toBe('true')
	expect(wrapper.get('#dropTarget .folder-loading').exists()).toBe(true)
	latest.resolve(listing('/DATA/other/current'))
	await flushPromises()
	expect(panel.isLoading).toBe(false)
	expect(panel.listData[0].name).toBe('current')
	expect(panel.listedPath).toBe('/DATA/other')
	expect(wrapper.get('#dropTarget').attributes()).not.toHaveProperty('inert')
	expect(wrapper.get('.content').attributes('aria-busy')).toBe('false')
	expect(wrapper.find('.folder-loading').exists()).toBe(false)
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

it('takes a paste snapshot, blocks duplicate submission and preserves a newer clipboard and folder', async (t) => {
	const { panel, getList, task, state } = await setup(t)
	const pending = Promise.withResolvers()
	task.mockReturnValueOnce(pending.promise)
	panel.operate('copy', { path: '/DATA/old/a' })
	const clipboard = state.operateObject
	const paste = panel.paste('skip')
	panel.paste()
	expect(task).toHaveBeenCalledExactlyOnceWith({
		type: 'copy',
		item: [
			{ from: '/DATA/old/a' },
		],
		to: '/DATA',
		style: 'skip',
	})
	expect(clipboard).not.toHaveProperty('to')
	panel.operate('move', { path: '/DATA/new/b' })
	await panel.getFileList('/DATA/new')
	getList.mockClear()
	pending.resolve({
		data: { success: 200 },
	})
	await paste
	expect(state.operateObject.type).toBe('move')
	expect(panel.isPasting).toBe(false)
	expect(getList).not.toHaveBeenCalled()
})

it('preserves a failed paste for retry and clears only a successful operation', async (t) => {
	const { panel, state, task } = await setup(t)
	const toast = vi.spyOn(panel.$buefy.toast, 'open').mockImplementation(() => {})
	t.onTestFinished(() => toast.mockRestore())
	panel.operate('copy', { path: '/DATA/docs/a' })
	task.mockResolvedValueOnce({
		data: { success: 409, message: 'File <exists>' },
	})
	await panel.paste()
	await flushPromises()
	expect(state.operateObject.type).toBe('copy')
	expect(toast).toHaveBeenCalledWith({ type: 'is-danger', message: 'File &lt;exists&gt;' })
	task.mockResolvedValueOnce({
		data: { success: 200 },
	})
	await panel.paste()
	expect(state.operateObject).toBeNull()
	expect(panel.isPasting).toBe(false)
})

it('ignores malformed progress events and refreshes once for a completed batch', async (t) => {
	const { panel, getList } = await setup(t)
	const notify = value => FilePanel.sockets['casaos:file:operate'].call(panel, {
		Properties: { file_operate: value },
	})
	notify('broken')
	notify('{}')
	expect(getList).not.toHaveBeenCalled()
	const done = { finished: true, to: panel.currentPath }
	notify(JSON.stringify({
		data: [done, done],
	}))
	expect(getList).toHaveBeenCalledOnce()
})

it('keeps a late dialog completion from refreshing another folder', async (t) => {
	const { panel, getList } = await setup(t)
	const open = vi.spyOn(panel.$buefy.modal, 'open').mockImplementation(() => {})
	t.onTestFinished(() => open.mockRestore())
	panel.showNewFolderModal()
	const { events, props } = open.mock.calls[0][0]
	expect(props.currentPath).toBe('/DATA')
	events.close()
	await panel.getFileList('/DATA/elsewhere')
	getList.mockClear()
	events.reload()
	expect(getList).not.toHaveBeenCalled()
	expect(panel.isModalOpen).toBe(false)
})
