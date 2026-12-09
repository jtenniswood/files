import { beforeEach, expect, it, vi } from 'vitest'
import actions from './actions'
import mutations from './mutations'

const api = vi.hoisted(() => ({
	getShutcutDetail: vi.fn(),
	saveShutcutDetail: vi.fn(),
}))
vi.mock('@/service/api.js', () => ({
	default: { users: api },
}))

const pin = name => ({ name, path: `/DATA/${name}`, type: 'folder' })
function reply(items) {
	return {
		data: { success: 200, data: items },
	}
}

function setup() {
	const state = { shortcutSession: 0, shortcutData: [], shortcutsLoaded: false }
	const context = {
		state,
		commit: (key, value) => mutations[key](state, value),
	}
	const add = name => actions.SET_SHORTCUT_DATA(context, items => [
		...items,
		pin(name),
	])
	return { state, context, add }
}

beforeEach(() => {
	vi.resetAllMocks()
	api.getShutcutDetail.mockResolvedValue(reply([
		pin('old'),
	]))
	api.saveShutcutDetail.mockImplementation(async items => reply(items))
})

it('orders rapid changes after startup, including a failed save, without losing existing pins', async () => {
	const { state, context, add } = setup()
	const read = actions.GET_SHORTCUT_DATA(context)
	const first = add('first')
	const second = add('second')
	await Promise.all([read, first, second])
	expect(api.getShutcutDetail).toHaveBeenCalledOnce()
	expect(state.shortcutData.map(item => item.name)).toEqual(['old', 'first', 'second'])
	api.saveShutcutDetail.mockRejectedValueOnce(new Error('Full'))
	const failure = add('failed')
	const retry = add('last')
	await expect(failure).rejects.toThrow('Full')
	await retry
	expect(state.shortcutData.map(item => item.name)).toEqual(['old', 'first', 'second', 'last'])
})

it('never replaces the server list after a failed or malformed first read', async () => {
	const { add } = setup()
	api.getShutcutDetail.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(reply([{}]))
	await expect(add('first')).rejects.toThrow('Offline')
	await expect(add('again')).rejects.toThrow('starred')
	expect(api.saveShutcutDetail).not.toHaveBeenCalled()
})

it('ignores the previous account’s pending response and queued edits after logout', async () => {
	const { context, state, add } = setup()
	const gate = Promise.withResolvers()
	api.getShutcutDetail.mockReturnValueOnce(gate.promise)
	const read = actions.GET_SHORTCUT_DATA(context)
	const pending = add('new')
	await Promise.resolve()
	mutations.CLEAR_USER(state)
	await actions.GET_SHORTCUT_DATA(context)
	expect(state.shortcutData.map(item => item.name)).toEqual(['old'])
	gate.resolve(reply([
		pin('private'),
	]))
	await Promise.all([read, pending])
	expect(state.shortcutData.map(item => item.name)).toEqual(['old'])
	expect(api.saveShutcutDetail).not.toHaveBeenCalled()
})
