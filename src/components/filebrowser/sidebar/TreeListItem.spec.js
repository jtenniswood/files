// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { expect, it } from 'vitest'
import TreeListItem from './TreeListItem.vue'
import { mixin } from '@/mixins/mixin'
import casaIcons from '@/plugins/casa-icons'

it('uses the standard folder icon for saved pins with legacy icons', async () => {
	const item = {
		name: 'Syncthing',
		path: '/DATA/Syncthing',
		type: 'folder',
		visible: true,
		starred: true,
		icon: 'folder-outline',
		pack: 'casa',
	}
	const row = mount(TreeListItem, {
		props: { item, isFolder: true, isShare: true },
		global: {
			plugins: [[Buefy, casaIcons]],
			provide: { filePanel: {} },
		},
	})

	await row.setProps({ item: { ...item, icon: 'downloads-outline', entry: { folder_icon: 'archive' } } })
	expect(row.get('img').attributes('src')).toBe('@/assets/img/filebrowser/folder-default.svg')
	expect(row.get('.overlay-layer i').classes()).toContain('casa-share')
})

it('uses the standard folder artwork regardless of folder name, type or saved icon', () => {
	const items = [
		{ name: 'AppData', folder_icon: 'archive' },
		{ name: 'Downloads' },
		{ name: 'Drive', type: 'usb' },
		{ name: 'Photos.svg' },
	]
	for (const item of items)
		expect(mixin.methods.getIconFile({ ...item, is_dir: true })).toBe('@/assets/img/filebrowser/folder-default.svg')
})
