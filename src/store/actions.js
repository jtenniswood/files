import $api from '@/service/api.js'

// The server replaces the full list. Serialize reads and changes per store
// so a later edit can use the last accepted list, even after a failed write.
const pending = new WeakMap()

function enqueue(context, operation) {
	const key = context.state ?? context
	const session = key.shortcutSession
	const current = () => key.shortcutSession === session
	// A new login must never wait for an old session's stalled request.
	const queue = pending.get(key)
	const previous = queue && queue.session === session
		? queue.pending
		: Promise.resolve()
	const result = previous.then(() => current() && operation(current))
	pending.set(key, {
		session,
		pending: result.catch(() => {}),
	})
	return result
}

function shortcutsFrom({ data }) {
	if (data?.success != null && Number(data.success) !== 200)
		throw new Error(data.message)
	const items = data?.data
	if (!Array.isArray(items) || items.some(item => typeof item?.path !== 'string' || typeof item.name !== 'string'))
		throw new Error('Files could not read starred items.')
	return items
}

async function load(context, current) {
	const response = await $api.users.getShutcutDetail()
	// Older dashboards return null when there are no pins.
	const items = response.data?.data === null && Number(response.data.success) === 200
		? []
		: shortcutsFrom(response)
	if (current())
		context.commit('SET_SHORTCUT_DATA', items)
	return items
}

function serializeShortcut(item) {
	const type = item.type === 'file'
		? 'file'
		: 'folder'
	return {
		...item,
		type,
		icon: type === 'file'
			? 'files-outline'
			: 'folder',
		pack: 'casa',
		visible: true,
		selected: true,
		extensions: null,
	}
}

export default {
	GET_SHORTCUT_DATA(context) {
		return enqueue(context, current => load(context, current))
	},

	SET_SHORTCUT_DATA(context, update) {
		return enqueue(context, async (current) => {
			let next = update
			if (typeof update === 'function') {
				// Never replace an unknown list with just the newest pin.
				const items = context.state.shortcutsLoaded
					? context.state.shortcutData
					: await load(context, current)
				if (!current())
					return
				next = update(items)
				if (next === items)
					return
			}
			const response = await $api.users.saveShutcutDetail(next.map(serializeShortcut))
			if (current())
				context.commit('SET_SHORTCUT_DATA', shortcutsFrom(response))
		})
	},
}
