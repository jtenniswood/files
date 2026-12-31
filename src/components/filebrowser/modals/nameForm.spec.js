// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { expect, it, vi } from 'vitest'
import NewFileModal from './NewFileModal.vue'
import NewFolderModal from './NewFolderModal.vue'
import RenameModal from './RenameModal.vue'

const ok = {
	data: { success: 200 },
}

function open(t, component) {
	const create = vi.fn().mockResolvedValue(ok)
	const createShare = vi.fn().mockResolvedValue(ok)
	const toast = vi.fn()
	const wrapper = mount(component, {
		props: component === RenameModal
			? {
					item: { name: 'old.txt', path: '/DATA/Docs/old.txt' },
				}
			: { currentPath: '/DATA/Docs' },
		global: {
			plugins: [Buefy],
			mocks: {
				$t: key => key,
				$api: {
					file: { create, rename: create },
					folder: { create },
					samba: {
						createShare,
						getUsers: async () => ({
							data: {
								data: ['admin'],
							},
						}),
					},
				},
				$buefy: {
					toast: { open: toast },
				},
			},
		},
	})
	t.onTestFinished(() => wrapper.unmount())
	return { wrapper, create, createShare, toast }
}

it.for([NewFolderModal, NewFileModal, RenameModal])('submits a name once and permits retry after an error', async (component, t) => {
	const { wrapper, create } = open(t, component)
	const pending = Promise.withResolvers()
	create.mockReturnValueOnce(pending.promise)
	const input = wrapper.find('input')
	expect(input.classes()).not.toContain('is-success')
	const submit = () => input.trigger('keyup', { key: 'Enter' })
	for (const name of ['', '.', '..']) {
		await input.setValue(name)
		await submit()
	}
	expect(create).not.toHaveBeenCalled()
	await input.setValue('report.txt')
	await submit()
	await submit()
	expect(create).toHaveBeenCalledOnce()
	expect(create.mock.calls[0].at(-1)).toBe('/DATA/Docs/report.txt')
	pending.resolve({
		data: { success: 409, message: 'Already exists' },
	})
	await flushPromises()
	expect(wrapper.text()).toContain('Already exists')
	expect(input.classes()).toContain('is-danger')
	expect(wrapper.emitted('close')).toBeUndefined()
	await wrapper.find('button').trigger('click')
	await flushPromises()
	expect(create).toHaveBeenCalledTimes(2)
	expect(wrapper.emitted('reload')).toHaveLength(1)
	expect(wrapper.emitted('close')).toHaveLength(1)
})

it('enforces the selected share account on Enter and keeps the submitted choice during creation', async (t) => {
	const { wrapper, create, createShare, toast } = open(t, NewFolderModal)
	await wrapper.setData({ shared: true, requireAccount: true })
	const submit = () => wrapper.find('input').trigger('keyup', { key: 'Enter' })
	await submit()
	expect(create).not.toHaveBeenCalled()
	expect(createShare).not.toHaveBeenCalled()
	const gate = Promise.withResolvers()
	create.mockReturnValueOnce(gate.promise)
	createShare.mockRejectedValueOnce(new Error('Share unavailable'))
	await wrapper.setData({ username: 'admin' })
	await submit()
	await wrapper.setData({ requireAccount: false })
	gate.resolve(ok)
	await flushPromises()
	expect(createShare).toHaveBeenCalledWith([
		expect.objectContaining({ anonymous: false, username: 'admin' }),
	])
	expect(toast).toHaveBeenCalledWith({ type: 'is-danger', message: 'Share unavailable' })
	expect(wrapper.emitted('reload')).toHaveLength(1)
	expect(wrapper.emitted('close')).toHaveLength(1)
})
