// @vitest-environment happy-dom
import { shallowMount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import GirdView from './GirdView.vue'
import ListView from './ListView.vue'

vi.mock('@/plugins/i18n', () => ({
	default: {
		global: {
			t: key => key,
		},
	},
}))

describe.each([
	['list', ListView, '.tr'],
	['grid', GirdView, '.node-card'],
])('%s selection', (_, view, card) => {
	function setup(t) {
		const items = ['a', 'b', 'c'].map(name => ({
			name,
			path: `/DATA/${name}`,
			isSelected: false,
			date: '2026-01-01',
			size: 1,
		}))
		const wrapper = shallowMount(view, {
			props: { listData: items },
			attachTo: document.body,
			global: {
				plugins: [Buefy],
				mocks: {
					$t: key => key,
					$store: { state: {} },
				},
			},
		})
		t.onTestFinished(() => wrapper.unmount())
		const rows = wrapper.findAll('[data-select-index]')
		expect(rows).toHaveLength(items.length)
		const measures = rows.map((row, i) => vi.spyOn(row.element, 'getBoundingClientRect').mockReturnValue(
			new DOMRect(10, 10 + i * 30, 20, 20),
		))
		const selected = () => items.filter(item => item.isSelected).map(item => item.name)
		const click = (index, modifiers) => wrapper.findAll('[data-select-index]')[index].get(card).trigger('click', modifiers)
		return {
			wrapper,
			items,
			measures,
			selected,
			click,
		}
	}

	it('keeps the range anchor with the file after reordering', async (t) => {
		const { wrapper, items, selected, click } = setup(t)
		await click(0, { metaKey: true })
		await wrapper.setProps({
			listData: [...items].reverse(),
		})
		await click(1, { shiftKey: true })
		expect(selected()).toEqual(['a', 'b'])
		await click(2, { ctrlKey: true })
		expect(selected()).toEqual(['b'])
	})

	it('does no idle scanning and batches drag events into one pass, even on a fast mouseup', async (t) => {
		const { wrapper, measures, selected } = setup(t)
		await new Promise(resolve => requestAnimationFrame(resolve))
		expect(measures[0]).not.toHaveBeenCalled()
		await wrapper.get('.select-parent').trigger('mousedown', { clientX: 1, clientY: 1 })
		for (const clientY of [12, 30, 55])
			document.dispatchEvent(new MouseEvent('mousemove', { clientX: 35, clientY }))
		document.dispatchEvent(new MouseEvent('mouseup'))
		await new Promise(resolve => requestAnimationFrame(resolve))
		expect(selected()).toEqual(['a', 'b'])
		for (const measure of measures)
			expect(measure).toHaveBeenCalledOnce()
		expect(wrapper.emitted('change')).toHaveLength(1)
		expect(wrapper.get('#selection').element.hidden).toBe(true)
	})

	it('keeps previous selections during additive drags and stops on blur', async (t) => {
		const { wrapper, selected, click } = setup(t)
		await click(2, { ctrlKey: true })
		await wrapper.get('.select-parent').trigger('mousedown', { ctrlKey: true, clientX: 1, clientY: 1 })
		document.dispatchEvent(new MouseEvent('mousemove', { clientX: 35, clientY: 22 }))
		await new Promise(resolve => requestAnimationFrame(resolve))
		expect(selected()).toEqual(['a', 'c'])
		document.dispatchEvent(new MouseEvent('mousemove', { clientX: 35, clientY: 55 }))
		window.dispatchEvent(new Event('blur'))
		await new Promise(resolve => requestAnimationFrame(resolve))
		expect(selected()).toEqual(['a', 'c'])
		expect(wrapper.get('#selection').element.hidden).toBe(true)
	})
})
