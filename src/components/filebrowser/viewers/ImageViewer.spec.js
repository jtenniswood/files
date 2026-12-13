// @vitest-environment happy-dom
import { shallowMount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { nextTick } from 'vue'
import ImageViewer from './ImageViewer.vue'

it('opens AVIF images and keeps them in the image viewer navigation', async () => {
	const jpeg = { name: 'first.jpg', path: '/DATA/first.jpg' }
	const avif = { name: 'photo.AVIF', path: '/DATA/photo.AVIF' }
	const text = { name: 'notes.txt', path: '/DATA/notes.txt' }
	const folder = { name: 'folder.avif', path: '/DATA/folder.avif', is_dir: true }
	const previousKeyHandler = window.onkeyup
	const wrapper = shallowMount(ImageViewer, {
		props: { item: avif, list: [jpeg, text, avif, folder] },
		global: {
			mocks: { $standaloneFiles: true, $t: key => key },
			renderStubDefaultSlot: true,
		},
	})

	try {
		expect(wrapper.vm.getPanelType(avif)).toBe('image-viewer')
		expect(wrapper.get('.viewer img').attributes('src')).toBe('/v3/file?path=%2FDATA%2Fphoto.AVIF')
		expect(wrapper.vm.disableNext).toBe(true)
		wrapper.vm.prev()
		await nextTick()
		expect(wrapper.get('.viewer img').attributes('src')).toBe('/v3/file?path=%2FDATA%2Ffirst.jpg')
		wrapper.vm.next()
		await nextTick()
		expect(wrapper.get('.viewer img').attributes('src')).toBe('/v3/file?path=%2FDATA%2Fphoto.AVIF')
	} finally {
		wrapper.unmount()
		window.onkeyup = previousKeyHandler
	}
})
