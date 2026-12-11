import { readJsonPreference, saveJsonPreference } from '@/browserPreferences'

export const parentOf = path => path.replace(/\/[^/]*$/, '') || '/'

export const SIDEBAR_ORDER_STORAGE_KEY = 'casaos-files-sidebar-order'

export function savedSidebarOrder(key = SIDEBAR_ORDER_STORAGE_KEY) {
	const order = readJsonPreference(key)
	return Array.isArray(order) ? order : []
}

export function saveSidebarOrder(key, order) {
	saveJsonPreference(key, order)
}

export function orderSidebarItems(folders, starred, order) {
	const entries = new Map(folders.filter(item => item.visible).map(item => [item.path, item]))
	for (const item of starred) {
		entries.set(item.path, { ...(entries.get(item.path) || item), starred: true })
	}
	return orderSidebarPaths(entries, order)
}

export function orderSidebarPaths(entries, order) {
	const ordered = []
	for (const path of order) {
		if (entries.has(path)) {
			ordered.push(entries.get(path))
			entries.delete(path)
		}
	}
	return [...ordered, ...entries.values()]
}

/**
 * The Starred entries as the sidebar shows them: each one is looked up in a listing of its parent
 * folder (one listing per parent). A folder pin is omitted when its path no longer points to a folder.
 * @param {Array} items the saved entries: { name, path, type: 'folder' | 'file', ... }
 * @param {Function} listFolder path => Promise of the folder's entries ({ path, is_dir, extensions, ... })
 * @return {Promise<Array>} new objects; `entry` is the listing entry when the item was found
 */
export async function checkStarred(items, listFolder) {
	const listings = {}
	await Promise.all([...new Set(items.map(item => parentOf(item.path)))].map(async (parent) => {
		try {
			const listing = await listFolder(parent)
			if (Array.isArray(listing))
				listings[parent] = listing
		} catch (error) {
			if (error?.response?.status === 404)
				listings[parent] = []
		}
	}))
	return items.flatMap((item) => {
		const isFile = item.type === 'file'
		const listing = listings[parentOf(item.path)]
		const entry = listing?.find(e => e.path === item.path && Boolean(e.is_dir) !== isFile)
		if (!isFile && listing && !entry)
			return []
		const fileIcon = item.icon && item.icon !== 'folder' ? item.icon : 'files-outline'
		return [{
			...item,
			icon: isFile ? fileIcon : 'folder-outline',
			pack: 'casa',
			visible: true,
			unavailable: !entry,
			entry: entry || null,
			extensions: entry ? entry.extensions : null,
		}]
	})
}
