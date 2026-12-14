// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import CodeEditor from './CodeEditor.vue'

// require.context has no Vite equivalent; an empty table makes $t return its key.
vi.mock('@/assets/lang', () => ({
	default: { en_us: {} },
}))

// happy-dom cannot run DOMPurify's whole-document sanitization. Exercise that
// behavior in a real browser and test the editor's mode switching here.
vi.mock('dompurify', () => ({
	default: {
		sanitize: source => new DOMParser().parseFromString(source, 'text/html').documentElement,
	},
}))

function replaceText(view, text) {
	view.dispatch({
		changes: { from: 0, to: view.state.doc.length, insert: text },
	})
}

function setup(text = 'metisro', name = 'sample.ass', headers, { standalone = false, startInSource = false } = {}) {
	const download = vi.fn(async () => ({ data: await text, headers }))
	const update = vi.fn().mockResolvedValue({
		data: { success: 200 },
	})
	const wrapper = mount(CodeEditor, {
		props: {
			item: { name, path: `/DATA/test/${name}` },
			startInSource,
		},
		global: {
			plugins: [Buefy, i18n],
			mocks: {
				$standaloneFiles: standalone,
				$api: {
					file: { download, update },
				},
				$buefy: {
					toast: {
						open: vi.fn(),
					},
				},
			},
		},
	})
	const editor = () => wrapper.findComponent({ name: 'CodeMirrorEditor' }).vm.view
	return { wrapper, editor, update }
}

describe('codeEditor', () => {
	it('keeps a conflicting edit open and sends the updated revision on later saves', async () => {
		const { wrapper, editor, update } = setup('original', 'note.txt', { 'x-files-version': 'first' })
		await flushPromises()
		update.mockResolvedValueOnce({
			data: { success: 200 },
			headers: { 'x-files-version': 'next' },
		})
		replaceText(editor(), 'saved')
		await wrapper.vm.saveFile()
		expect(update).toHaveBeenCalledWith('/DATA/test/note.txt', 'saved', 'first')
		replaceText(editor(), 'my edits')
		update.mockRejectedValueOnce(new Error('This file changed'))
		await wrapper.vm.saveFile(true)
		expect(update).toHaveBeenLastCalledWith('/DATA/test/note.txt', 'my edits', 'next')
		expect(wrapper.vm.isChange).toBe(true)
		expect(wrapper.emitted('close')).toBeUndefined()
		expect(editor().state.doc.toString()).toBe('my edits')
		wrapper.unmount()
	})

	it('shows the text of the file it opened', async () => {
		const { editor } = setup('metisro')
		await flushPromises()
		expect(editor().state.doc.toString()).toBe('metisro')
	})

	it('saves what the editor holds, and a fresh read is not a pending change', async () => {
		const { wrapper, editor, update } = setup('metisro')
		await flushPromises()
		expect(wrapper.vm.isChange).toBe(false)

		replaceText(editor(), 'metisro edited')
		await wrapper.vm.$nextTick()
		expect(wrapper.vm.isChange).toBe(true)

		wrapper.vm.saveFile()
		expect(update).toHaveBeenCalledWith('/DATA/test/sample.ass', 'metisro edited')
	})

	it('blocks saves while loading and after a failed read, including keyboard saves', async () => {
		const read = Promise.withResolvers()
		const { wrapper, editor, update } = setup(read.promise)
		const save = wrapper.findAll('button').find(button => button.text().trim() === 'Save')
		expect(save.element.disabled).toBe(true)
		editor().contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }))
		read.reject(new Error('Read failed'))
		await flushPromises()
		expect(wrapper.vm.fileReadFailed).toBe(true)
		expect(editor().state.readOnly).toBe(true)
		expect(save.element.disabled).toBe(true)
		editor().contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true }))
		expect(update).not.toHaveBeenCalled()
	})

	it.each(['ctrlKey', 'metaKey'])('saves the current text using %s and S', async (modifier) => {
		const { wrapper, editor, update } = setup('initial')
		await flushPromises()
		replaceText(editor(), 'changed')
		editor().contentDOM.dispatchEvent(new KeyboardEvent('keydown', {
			key: 's',
			[modifier]: true,
			bubbles: true,
		}))
		expect(update).toHaveBeenCalledWith('/DATA/test/sample.ass', 'changed')
		await flushPromises()
		wrapper.unmount()
	})

	it('allows writing an initially empty file', async () => {
		const { wrapper, editor, update } = setup('')
		await flushPromises()
		expect(editor().state.readOnly).toBe(false)
		replaceText(editor(), 'New text')
		wrapper.vm.saveFile()
		expect(update).toHaveBeenCalledWith('/DATA/test/sample.ass', 'New text')
	})

	it('keeps newer edits open when a previous save finishes and ignores duplicate saves', async () => {
		const { wrapper, editor, update } = setup()
		await flushPromises()
		const save = Promise.withResolvers()
		update.mockReturnValueOnce(save.promise)
		replaceText(editor(), 'First edit')
		wrapper.vm.saveFile(true)
		replaceText(editor(), 'Second edit')
		wrapper.vm.saveFile()
		expect(update).toHaveBeenCalledTimes(1)
		save.resolve({
			data: { success: 200 },
		})
		await flushPromises()
		expect(wrapper.vm.isChange).toBe(true)
		expect(wrapper.emitted('close')).toBeUndefined()
		wrapper.vm.saveFile(true)
		await flushPromises()
		expect(wrapper.vm.$buefy.toast.open).toHaveBeenCalledOnce()
		expect(update).toHaveBeenLastCalledWith('/DATA/test/sample.ass', 'Second edit')
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	it('keeps edits available for retry and preserves Windows line endings', async () => {
		const { wrapper, editor, update } = setup('one\r\ntwo\r\n')
		await flushPromises()
		replaceText(editor(), 'one\ntwo\nthree\n')
		update.mockRejectedValueOnce(new Error('Disk full'))
		wrapper.vm.saveFile(true)
		await flushPromises()
		expect(wrapper.vm.isChange).toBe(true)
		expect(wrapper.emitted('close')).toBeUndefined()
		wrapper.vm.saveFile()
		await flushPromises()
		expect(update).toHaveBeenCalledTimes(2)
		expect(update).toHaveBeenLastCalledWith('/DATA/test/sample.ass', 'one\r\ntwo\r\nthree\r\n')
		expect(wrapper.vm.isChange).toBe(false)
	})

	it('shows standalone HTML previews without an Edit button and supports a separate source entry', async () => {
		const source = '<h1>Example</h1>'
		const { wrapper: preview } = setup(source, 'sample.html', undefined, { standalone: true })
		const { wrapper: editor, update } = setup(source, 'sample.html', undefined, { standalone: true, startInSource: true })
		await flushPromises()

		const button = (wrapper, text) => wrapper.findAll('button').find(button => button.text().trim() === text)
		expect(preview.get('iframe').attributes('srcdoc')).toContain(source)
		expect(button(preview, 'Edit')).toBeUndefined()
		expect(button(preview, 'Download')).toBeDefined()
		expect(editor.find('iframe').exists()).toBe(false)
		await button(editor, 'Preview').trigger('click')
		expect(editor.get('iframe').attributes('srcdoc')).toContain(source)
		await button(editor, 'Back to source').trigger('click')
		await button(editor, 'Save').trigger('click')
		expect(update).toHaveBeenCalledWith('/DATA/test/sample.html', source)
	})

	it.each(['sample.html', 'sample.HTM'])('renders %s first and lets the user edit the source', async (name) => {
		const source = '<h1>Example page</h1>'
		const { wrapper, editor, update } = setup(source, name)
		await flushPromises()

		const preview = wrapper.get('iframe')
		expect(preview.attributes('sandbox')).toBe('')
		expect(preview.attributes('srcdoc')).toContain(source)
		const editorContainer = wrapper.get('.vue-codemirror').element.parentElement
		expect(editorContainer.style.display).toBe('none')

		const button = text => wrapper.findAll('button').find(button => button.text().trim() === text)
		await button('Edit').trigger('click')
		expect(wrapper.find('iframe').exists()).toBe(false)
		expect(editorContainer.style.display).not.toBe('none')
		expect(editor().state.doc.toString()).toBe(source)
		replaceText(editor(), '<h1>Updated page</h1>')
		await wrapper.vm.$nextTick()
		await button('Preview').trigger('click')
		expect(wrapper.get('iframe').attributes('srcdoc')).toContain('<h1>Updated page</h1>')
		expect(wrapper.vm.isChange).toBe(true)
		expect(update).not.toHaveBeenCalled()
	})
})
