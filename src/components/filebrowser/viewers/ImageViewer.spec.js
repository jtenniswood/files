// @vitest-environment happy-dom
import { shallowMount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import ImageViewer from './ImageViewer.vue'

it('opens AVIF images and keeps them in the image viewer navigation', async () => {
	const jpeg = { name: 'first.jpg', path: '/DATA/first.jpg' }
	const avif = { name: 'photo.AVIF', path: '/DATA/photo.AVIF' }
	const text = { name: 'notes.txt', path: '/DATA/notes.txt' }
	const folder = { name: 'folder.avif', path: '/DATA/folder.avif', is_dir: true }
	const wrapper = shallowMount(ImageViewer, {
		props: {
			item: avif,
			list: [jpeg, text, avif, folder],
		},
		global: {
			mocks: {
				$standaloneFiles: true,
				$t: key => key,
			},
			renderStubDefaultSlot: true,
		},
	})

	try {
		expect(wrapper.vm.getPanelType(avif)).toBe('image-viewer')
		expect(wrapper.get('.viewer img').attributes('src')).toBe('/v3/file?path=%2FDATA%2Fphoto.AVIF')
		expect(wrapper.vm.disableNext).toBe(true)
		expect(wrapper.find('button[aria-label="Delete"]').exists()).toBe(false)
		wrapper.vm.prev()
		await nextTick()
		expect(wrapper.get('.viewer img').attributes('src')).toBe('/v3/file?path=%2FDATA%2Ffirst.jpg')
		wrapper.vm.next()
		await nextTick()
		expect(wrapper.get('.viewer img').attributes('src')).toBe('/v3/file?path=%2FDATA%2Fphoto.AVIF')
	} finally {
		wrapper.unmount()
	}
})

it('confirms deletion of the displayed image and closes after a successful deletion', async () => {
	const first = { name: 'first.jpg', path: '/DATA/first.jpg' }
	const second = { name: 'second.jpg', path: '/DATA/second.jpg' }
	const confirmDelete = vi.fn()
	const wrapper = shallowMount(ImageViewer, {
		props: {
			item: first,
			list: [first, second],
		},
		global: {
			mocks: {
				$standaloneFiles: true,
				$t: key => key,
			},
			provide: {
				filePanel: { canChangeHere: true, confirmDelete },
			},
			renderStubDefaultSlot: true,
		},
	})

	try {
		await wrapper.get('button[aria-label="INext"]').trigger('click')
		const deleteButton = wrapper.get('button[aria-label="Delete"]')
		await deleteButton.trigger('click')
		expect(confirmDelete).toHaveBeenCalledExactlyOnceWith([second], expect.any(Function))
		expect(wrapper.emitted('close')).toBeUndefined()

		const [, afterConfirm] = confirmDelete.mock.calls[0]
		await afterConfirm(Promise.resolve(false))
		expect(wrapper.emitted('close')).toBeUndefined()

		await deleteButton.trigger('click')
		const [, retryAfterConfirm] = confirmDelete.mock.calls[1]
		await retryAfterConfirm(Promise.resolve(true))
		expect(wrapper.emitted('close')).toHaveLength(1)
	} finally {
		wrapper.unmount()
	}
})
