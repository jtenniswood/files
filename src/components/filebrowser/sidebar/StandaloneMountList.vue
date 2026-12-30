<template>
	<section v-if="mountItems.length" class="sidebar-mounts" :aria-label="$t('Mount points')">
		<draggable v-model="mountItems" :animation="motion === 'reduce' ? 0 : 120" :delay="160" :delay-on-touch-only="true"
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
		<sidebar-context-menu ref="mountMenu" :actions="mountMenuActions" :label="$t('Mount points')" @select="selectMountAction" />
	</section>
</template>

<script>
import { usePreferredReducedMotion } from '@vueuse/core'
import Draggable from 'vuedraggable'
import { reportFileError, requireSuccess } from '../fileOperations'
import { mountDisplayName } from './mountName.js'
import SidebarContextMenu from './SidebarContextMenu.vue'
import { orderSidebarPaths, savedSidebarOrder, saveSidebarOrder } from './starred.js'
import TreeListItem from './TreeListItem.vue'

const mountOrderKey = 'casaos-files-mount-order'

export default {
	components: { Draggable, SidebarContextMenu, TreeListItem },
	props: {
		paths: { type: Array, required: true },
		smbDrives: {
			type: Array,
			default: () => [],
		},
		isActive: Boolean,
	},
	emits: ['smb-change'],
	setup() {
		return { motion: usePreferredReducedMotion() }
	},
	data() {
		return {
			mountOrder: savedSidebarOrder(mountOrderKey),
			contextDrive: null,
			updatingMount: false,
		}
	},
	computed: {
		mountMenuActions() {
			const actions = [
				{
					id: 'hide',
					label: this.$t('Hide from sidebar'),
				},
				{
					id: 'rename',
					label: this.$t('Rename mount'),
				},
			]
			if (this.contextDrive?.smbDrive) {
				actions.push({
					id: 'remove',
					label: this.$t('Remove mount'),
				})
			}
			return actions
		},
		mountItems: {
			get() {
				const smbDrives = new Map(this.smbDrives.map(drive => [drive.path, drive]))
				const entries = new Map(this.paths.map((path) => {
					const smbDrive = smbDrives.get(path)
					return [path, {
						name: mountDisplayName(path, this.$store.state.sidebarNames, smbDrive),
						path,
						icon: smbDrive ? 'nas' : 'storage-other',
						pack: smbDrive ? 'mdi' : 'casa',
						smbDrive,
						visible: true,
					}]
				}))
				for (const path of this.$store.state.hiddenDrives ?? [])
					entries.delete(path)
				return orderSidebarPaths(entries, this.mountOrder)
			},
			set(items) {
				const paths = items.map(item => item.path)
				const visible = new Set(paths)
				let index = 0
				// Keep slots for temporarily disconnected mounts.
				const order = this.mountOrder.map(path => visible.has(path)
					? paths[index++]
					: path)
				this.mountOrder = [
					...order,
					...paths.slice(index),
				]
				saveSidebarOrder(mountOrderKey, this.mountOrder)
			},
		},
	},
	methods: {
		openMountMenu(event, item) {
			this.closeMountMenu()
			if (this.updatingMount)
				return
			this.contextDrive = item
			this.$refs.mountMenu.open(event)
		},
		closeMountMenu() {
			this.$refs.mountMenu?.close()
		},
		selectMountAction(action) {
			this.closeMountMenu()
			if (action === 'hide') {
				this.$store.commit('SET_DRIVE_HIDDEN', { path: this.contextDrive.path, hidden: true })
				return
			}
			const { path, name: currentLabel, smbDrive: drive } = this.contextDrive
			if (action === 'rename') {
				this.$buefy.dialog.prompt({
					title: this.$t('Rename mount'),
					message: drive
						? this.$t('Drive name')
						: this.$t('Sidebar name in this browser. Clear to restore the default.'),
					inputAttrs: { value: currentLabel, maxlength: 64, required: !!drive },
					confirmText: this.$t('Rename'),
					cancelText: this.$t('Cancel'),
					trapFocus: true,
					onConfirm: (value) => {
						const label = value.trim()
						if (label === currentLabel)
							return
						if (drive)
							return this.updateMount(drive, () => this.$api.file.renameSmbDrive(drive.name, label))
						this.$store.commit('SET_SIDEBAR_NAME', { path, name: label })
					},
				})
			} else if (action === 'remove' && drive) {
				return this.updateMount(drive, () => this.$api.file.disconnectSmbDrive(drive.name))
			}
		},
		async updateMount(drive, request) {
			if (this.updatingMount || !this.smbDrives.some(item => item.path === drive.path))
				return
			this.updatingMount = true
			try {
				const response = await request()
				this.$emit('smb-change', requireSuccess(response))
			} catch (error) {
				reportFileError(this, error)
			} finally {
				this.updatingMount = false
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
