import escape from 'lodash/escape'
import { parentOf } from './sidebar/starred'

export function fileErrorMessage(error, fallback) {
	return error?.response?.data?.message || error?.message || fallback
}

export function reportFileError(vm, error) {
	const message = fileErrorMessage(error, vm.$t('Something went wrong.'))
	vm.$buefy.toast.open({
		message: escape(message),
		type: 'is-danger',
	})
}

// Some servers return an error inside a successful HTTP response.
export function requireSuccess({ data }) {
	if (Number(data?.success) !== 200)
		throw new Error(data?.message)
	return data.data
}

function asList(items) {
	return Array.isArray(items)
		? items
		: [items]
}

export function operate(type, items) {
	const item = asList(items).map(entry => ({ from: entry.path }))
	this.$store.commit('SET_OPERATE_OBJECT', { type, item })
	this.$refs.dropDown?.toggle()
}

export function hasPasteData() {
	return this.$store.state.operateObject != null
}

export async function transferFiles(task, clipboard) {
	if (this.isMovingFiles || this.isPasting || this.isUnmounted)
		return
	const busy = clipboard ? 'isPasting' : 'isMovingFiles'
	this[busy] = true
	try {
		requireSuccess(await this.$api.batch.task(task))
		if (!this.isUnmounted && clipboard && this.$store.state.operateObject === clipboard)
			this.$store.commit('SET_OPERATE_OBJECT', null)
	} catch (error) {
		if (!this.isUnmounted)
			reportFileError(this, error)
	} finally {
		this[busy] = false
		// A failed batch can leave some entries changed. Never refresh a
		// different folder or reopen a panel the user already left.
		if (this.$standaloneFiles && !this.isUnmounted && this.pageType === 'file'
			&& (this.currentPath === task.to || task.item.some(entry => parentOf(entry.from) === this.currentPath))) {
			this.reload()
		}
	}
}

export async function updatePins(vm, update) {
	try {
		await vm.$store.dispatch('SET_SHORTCUT_DATA', update)
	} catch (error) {
		reportFileError(vm, error)
	}
}

export function pinItem(vm, item, pinned) {
	const { name, path } = item
	const type = item.is_dir ? 'folder' : 'file'
	return updatePins(vm, (items) => {
		if (items.some(entry => entry.path === path) === pinned)
			return items
		return pinned
			? [
					...items,
					{ name, path, type },
				]
			: items.filter(entry => entry.path !== path)
	})
}

export async function deleteItem(items) {
	const paths = asList(items).map(item => item.path)
	try {
		requireSuccess(await this.$api.batch.delete(JSON.stringify(paths)))
		if (this.isUnmounted)
			return
		for (const item of this.$store.state.shortcutData) {
			const shareId = item.extensions?.share?.id
			if (shareId != null && paths.includes(item.path))
				await this.$api.samba.deleteShare(shareId).catch(error => reportFileError(this, error))
		}
		await updatePins(this, (shortcuts) => {
			const remaining = shortcuts.filter(item => !paths.includes(item.path)
				&& (item.type === 'file' || !paths.some(path => item.path.startsWith(`${path}/`))))
			return remaining.length === shortcuts.length
				? shortcuts
				: remaining
		})
		return true
	} catch (error) {
		reportFileError(this, error)
		return false
	} finally {
		if (!this.isUnmounted)
			this.reload()
	}
}
