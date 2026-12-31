// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import UploaderList from './list.vue'
import Uploader from './uploader.vue'

vi.mock('@/mixins/mixin', async () => {
	const { renderSize } = await import('@/mixins/file_utils')
	return { mixin: { methods: { renderSize, getIconFile: () => '' } } }
})

it.for(['photo.png', 'album/photo.png'])('updates the upload row for %s', async (path, { onTestFinished }) => {
	const wrapper = mount(Uploader, {
		props: { autoStart: false },
		slots: { default: () => h(UploaderList) },
		global: {
			mocks: { $standaloneFiles: true, $t: key => key },
			stubs: { BIcon: true },
		},
	})
	onTestFinished(() => wrapper.unmount())
	const uploader = wrapper.vm.uploader

	const input = new File(['abcd'], 'photo.png')
	if (path.includes('/'))
		Object.defineProperty(input, 'webkitRelativePath', { value: path })
	uploader.addFile(input)
	await nextTick()

	const uploadingFile = uploader.files[0]
	const rootFile = uploader.fileList[0]
	const row = wrapper.get('.uploader-file')
	expect(row.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('0')

	vi.spyOn(uploadingFile, 'progress').mockReturnValue(0.5)
	vi.spyOn(uploadingFile, 'isUploading').mockReturnValue(true)
	uploader.trigger('fileProgress', rootFile, uploadingFile)
	await nextTick()

	expect(row.text()).toContain('2 Bytes/4 bytes')
	expect(row.text()).toContain('Uploading')
	expect(row.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('50')
	expect(row.get('.task-progress-fill').element.style.width).toBe('50%')

	uploader.trigger('fileSuccess', rootFile, uploadingFile, '')
	await nextTick()
	expect(row.attributes('status')).toBe('Uploading')

	uploader.trigger('fileComplete', rootFile, uploadingFile)
	await nextTick()
	expect(row.attributes('status')).toBe('success')
	expect(row.find('[role="progressbar"]').exists()).toBe(false)

	uploader.addFile(new File(['e'], 'next.png'))
	await nextTick()
	expect(wrapper.findAll('.uploader-file')).toHaveLength(2)

	uploader.files[1].cancel()
	await nextTick()
	expect(wrapper.findAll('.uploader-file')).toHaveLength(1)
})
