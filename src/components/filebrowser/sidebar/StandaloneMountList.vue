<template>
	<section v-if="mountItems.length" class="sidebar-mounts" :aria-label="$t('Mount points')">
		<draggable v-model="mountItems" :animation="180" :delay="160" :delay-on-touch-only="true"
			class="ul" ghost-class="sidebar-drag-ghost" item-key="path" @start="closeMountMenu">
			<template #item="{ element: item, index }">
				<tree-list-item :is-active="isActive" :item="item" class="mount-point" role="link" tabindex="0"
					aria-haspopup="menu"
					aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" :title="$t('Drag to reorder, or use Alt + Up or Down')"
					@contextmenu="openMountMenu($event, item)" @keydown.context-menu="openMountMenu($event, item)"
					@keydown.shift.f10="openMountMenu($event, item)"
					@keydown.alt.up.prevent="move(index, -1)" @keydown.alt.down.prevent="move(index, 1)" />
			</template>
		</draggable>
		<sidebar-context-menu ref="mountMenu" :action="$t('Hide from sidebar')" :label="$t('Mount points')" @select="hideMount">
			<button v-if="contextDrive?.smbDrive" role="menuitem" type="button" class="dropdown-item" @click="removeMount">
				{{ $t('Remove mount') }}
			</button>
		</sidebar-context-menu>
	</section>
</template>

<script>
import Draggable from 'vuedraggable'
import { reportFileError, requireSuccess } from '../fileOperations'
import SidebarContextMenu from './SidebarContextMenu.vue'
import TreeListItem from './TreeListItem.vue'
import { orderSidebarPaths, saveSidebarOrder, savedSidebarOrder } from './starred.js'

const mountOrderKey = 'casaos-files-mount-order'

export default {
	components: { Draggable, SidebarContextMenu, TreeListItem },
	props: {
		paths: { type: Array, required: true },
		smbDrives: { type: Array, default: () => [] },
		isActive: Boolean,
	},
	emits: ['smb-change'],
	data() {
		return {
			mountOrder: savedSidebarOrder(mountOrderKey),
			contextDrive: null,
			removingMount: false,
		}
	},
	computed: {
		mountItems: {
			get() {
				const smbDrives = new Map(this.smbDrives.map(drive => [drive.path, drive]))
				const entries = new Map(this.paths.map(path => [path, {
					name: path.split('/').pop(),
					path,
					icon: 'storage-other',
					pack: 'casa',
					smbDrive: smbDrives.get(path),
					visible: true,
				}]))
				for (const path of this.$store.state.hiddenDrives ?? [])
					entries.delete(path)
				return orderSidebarPaths(entries, this.mountOrder)
			},
			set(items) {
				const paths = items.map(item => item.path)
				const visible = new Set(paths)
				let index = 0
				// Keep slots for temporarily disconnected mounts.
				const order = this.mountOrder.map(path => visible.has(path) ? paths[index++] : path)
				this.mountOrder = [...order, ...paths.slice(index)]
				saveSidebarOrder(mountOrderKey, this.mountOrder)
			},
		},
	},
	methods: {
		openMountMenu(event, item) {
			this.closeMountMenu()
			if (this.removingMount)
				return
			this.contextDrive = item
			this.$refs.mountMenu.open(event)
		},
		closeMountMenu() {
			this.$refs.mountMenu?.close()
		},
		hideMount() {
			this.closeMountMenu()
			this.$store.commit('SET_DRIVE_HIDDEN', { path: this.contextDrive.path, hidden: true })
		},
		async removeMount() {
			const drive = this.contextDrive?.smbDrive
			if (this.removingMount || !drive || !this.smbDrives.some(item => item.path === drive.path))
				return
			this.closeMountMenu()
			this.removingMount = true
			try {
				const response = await this.$api.file.disconnectSmbDrive(drive.name)
				this.$emit('smb-change', requireSuccess(response))
			} catch (error) {
				reportFileError(this, error)
			} finally {
				this.removingMount = false
			}
		},
		move(from, offset) {
			const items = this.mountItems
			const to = from + offset
			if (to >= 0 && to < items.length) {
				items.splice(to, 0, ...items.splice(from, 1))
				this.mountItems = items
			}
		},
	},
}
</script>

<style scoped>
.sidebar-mounts:not(:first-child) {
	margin-top: 0.75rem;
}

.mount-point :deep(.list-item) {
	cursor: grab;
}

.sidebar-drag-ghost {
	opacity: 0.4;
}
</style>
