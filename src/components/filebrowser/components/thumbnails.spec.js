// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterAll, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import IconContainer from './IconContainer.vue'
import ListIconContainer from './ListIconContainer.vue'

vi.mock('@/mixins/mixin', async (importOriginal) => {
	const { mixin } = await importOriginal()
	return {
		mixin: {
			...mixin,
			methods: {
				...mixin.methods,
				getIconFile: () => '/placeholder.svg',
			},
		},
	}
})

const observed = new Set()
let notify
const create = vi.fn()
vi.stubGlobal('IntersectionObserver', class {
	constructor(callback) {
		create()
		notify = callback
	}

	observe(target) {
		observed.add(target)
	}

	unobserve(target) {
		observed.delete(target)
	}
})
afterAll(() => vi.unstubAllGlobals())

function icon(t, component, name) {
	const wrapper = mount(component, {
		props: {
			item: { name, path: `/DATA/${name}` },
		},
		global: {
			mocks: {
				$standaloneFiles: true,
				$protocol: 'http:',
				$baseURL: 'localhost',
				$store: { state: {} },
			},
		},
	})
	t.onTestFinished(() => wrapper.unmount())
	return wrapper
}

it('shares one observer across image rows and loads only visible images', async (t) => {
	const file = icon(t, IconContainer, 'notes.txt')
	const grid = icon(t, IconContainer, 'photo.JPG')
	const list = icon(t, ListIconContainer, 'photo.AVIF')
	expect(create).toHaveBeenCalledOnce()
	expect(observed.size).toBe(2)
	expect(observed.has(file.element)).toBe(false)
	notify([
		{ target: grid.element, isIntersecting: false },
		{ target: list.element, isIntersecting: true },
	])
	await nextTick()
	expect(grid.get('img').attributes('src')).toBe('/placeholder.svg')
	const preview = list.get('img[decoding="async"]')
	expect(preview.attributes('src')).toContain('/v1/image?')
	expect(observed.size).toBe(1)
	Object.defineProperty(preview.element, 'naturalWidth', { value: 800 })
	await preview.trigger('load')
	expect(list.get('img').classes()).toContain('thumb-w')
	expect(list.findAll('img')).toHaveLength(1)
	grid.unmount()
	expect(observed.size).toBe(0)
})

it.for([IconContainer, ListIconContainer])('keeps an icon on failure and resets reused rows', async (component, t) => {
	const wrapper = icon(t, component, 'bad.png')
	notify([
		{ target: wrapper.element, isIntersecting: true },
	])
	await nextTick()
	await wrapper.get('img[decoding="async"]').trigger('error')
	expect(wrapper.get('img').attributes('src')).toBe('/placeholder.svg')
	await wrapper.setProps({
		item: { path: '/DATA/other.SVG', name: 'other.SVG' },
	})
	notify([
		{ target: wrapper.element, isIntersecting: true },
	])
	await nextTick()
	expect(wrapper.get('img[decoding="async"]').attributes('src')).toContain('/v3/file?')
	await wrapper.setProps({
		item: { path: '/DATA/other.SVG', name: 'other.SVG', is_dir: true },
	})
	expect(wrapper.find('img[decoding="async"]').exists()).toBe(false)
	expect(observed.size).toBe(0)
})
