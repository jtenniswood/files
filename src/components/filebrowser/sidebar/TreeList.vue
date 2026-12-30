<template>
	<draggable v-if="!$standaloneFiles || sidebarItems.length" v-model="sidebarItems" :animation="motion === 'reduce' ? 0 : 120"
		:delay="160" :delay-on-touch-only="true"
		class="ul" ghost-class="sidebar-drag-ghost" item-key="path" @start="closePinMenu">
		<template #item="{ element: item }">
			<tree-list-item :is-active="isActive" :is-folder="item.type !== 'file'" :is-share="checkSharevisibility(item)" :item="item"
				:display-name="item.starred && item.type !== 'file' ? sidebarNames[item.path] : undefined"
				:aria-haspopup="item.starred ? 'menu' : null" :role="item.starred ? 'link' : null"
				:tabindex="item.starred ? 0 : null" icon-color="casa-color-blue"
				@contextmenu="openPinMenu($event, item)" @keydown.context-menu="openPinMenu($event, item)"
				@keydown.shift.f10="openPinMenu($event, item)" />
		</template>
	</draggable>
	<sidebar-context-menu ref="pinMenu" :actions="pinMenuActions" :label="$t('Pinned')" @select="selectPinAction" />
</template>

<script>
import { usePreferredReducedMotion } from '@vueuse/core'
import draggable from 'vuedraggable'
import events from '@/events/events'
import { mixin } from '@/mixins/mixin'
import { pinItem, reportFileError } from '../fileOperations'
import { accountFolderItems, homeFolders } from '../fileRoot.js'
import SidebarContextMenu from './SidebarContextMenu.vue'
import { checkStarred, orderSidebarItems, savedSidebarOrder, saveSidebarOrder, SIDEBAR_ORDER_STORAGE_KEY } from './starred.js'
import TreeListItem from './TreeListItem.vue'

export default {
	components: {
		SidebarContextMenu,
		Draggable: draggable,
		TreeListItem,
	},
	mixins: [mixin],
	inject: ['filePanel'],
	props: {
		path: {
			type: String,
			default: '',
		},
		autoLoad: {
			type: Boolean,
			default: false,
		},
		isActive: {
			type: Boolean,
			default: true,
		},
	},
	setup() {
		return { motion: usePreferredReducedMotion() }
	},
	data() {
		return {
			rootDataList: [
				{
					name: 'Root',
					pack: 'casa',
					path: '/',
					visible: true,
					selected: true,
					extensions: null,
				},
			],

			dataList: [],
			starredList: [],
			sidebarOrder: savedSidebarOrder(),
			contextPin: null,
			unpinPending: false,
			pinRequest: 0,
			folderRequest: 0,
			disposed: false,
		}
	},
	computed: {
		sidebarNames() {
			return this.$store.state.sidebarNames
		},
		pinMenuActions() {
			const unpin = {
				id: 'unpin',
				label: this.$t('Unpin'),
			}
			if (this.contextPin && this.contextPin.type !== 'file') {
				return [
					{
						id: 'rename',
						label: this.$t('Rename in sidebar'),
					},
					unpin,
				]
			}
			return [unpin]
		},
		initFolders() {
			return homeFolders(this.filePanel.rootPath || '/DATA')
		},
		// an account sees its folders, in place of Root and the home folders
		accountItems() {
			return this.filePanel.accountFolders
				? accountFolderItems(this.filePanel.accountFolders.folders)
				: null
		},
		sidebarItems: {
			get() {
				if (this.$standaloneFiles) {
					const isPin = item => !this.filePanel.standaloneMountPoints.includes(item.path)
					return orderSidebarItems([], this.starredList.filter(isPin), this.sidebarOrder)
				}
				const folders = this.accountItems || [
					...this.rootDataList,
					...this.dataList,
				]
				return orderSidebarItems(folders, this.starredList, this.sidebarOrder)
			},
			set(items) {
				this.sidebarOrder = items.map(item => item.path)
				saveSidebarOrder(SIDEBAR_ORDER_STORAGE_KEY, this.sidebarOrder)
			},
		},
	},
	watch: {
		'filePanel.fileRootReady': function (ready) {
			if (ready) {
				this.getNewList()
			}
		},
		// a star added or removed anywhere (context menu, new folder, a deleted item)
		'$store.state.shortcutData': function () {
			this.refreshStarred()
		},
	},
	async created() {
		// Get the shortcut detail for the first time and save it to store
		try {
			await this.$store.dispatch('GET_SHORTCUT_DATA')
		} catch (error) {
			if (!this.disposed)
				reportFileError(this, error)
		}
		if (!this.disposed && this.filePanel.fileRootReady) {
			this.getNewList()
		}
	},

	mounted() {
		this.$EventBus.$on(events.RELOAD_FILE_LIST, this.getNewList)

		this.dataList = [...this.initFolders]
	},
	beforeUnmount() {
		this.disposed = true
		this.pinRequest++
		this.folderRequest++
		this.$EventBus.$off(events.RELOAD_FILE_LIST, this.getNewList)
	},
	methods: {
		async getNewList() {
			const request = ++this.folderRequest
			if (this.$standaloneFiles || this.accountItems)
				return this.refreshStarred()
			const folders = this.initFolders
			try {
				const results = await Promise.all([
					this.$api.folder.getList(this.rootDataList[0].path),
					this.$api.folder.getList(folders[0].path),
				])
				if (request !== this.folderRequest)
					return
				const entries = new Map()
				for (const response of results) {
					for (const item of response.data.data.content) {
						if (item.is_dir)
							entries.set(item.path, item)
					}
				}
				this.dataList = folders.map(dir => ({
					...dir,
					visible: entries.has(dir.path),
					extensions: entries.get(dir.path)?.extensions ?? null,
				}))
			} catch (error) {
				if (request === this.folderRequest)
					reportFileError(this, error)
			}
			if (request === this.folderRequest)
				await this.refreshStarred()
		},

		async refreshStarred() {
			const request = ++this.pinRequest
			const starred = this.$store.state.shortcutData || []
			const list = await checkStarred(starred, path => this.$api.folder.getList(path).then(res => res.data.data.content))
			// a newer refresh may have started meanwhile: only the store's current list is drawn
			if (request === this.pinRequest && starred === this.$store.state.shortcutData) {
				this.starredList = list
			}
		},

		openPinMenu(event, item) {
			this.closePinMenu()
			if (!item.starred || this.unpinPending)
				return
			this.contextPin = item
			this.$refs.pinMenu.open(event)
		},

		closePinMenu() {
			this.$refs.pinMenu?.close()
		},

		selectPinAction(action) {
			this.closePinMenu()
			const item = this.contextPin
			if (action === 'rename' && item.type !== 'file') {
				const { path, name: defaultName } = item
				this.$buefy.dialog.prompt({
					title: this.$t('Rename in sidebar'),
					message: this.$t('Sidebar name in this browser. Clear to restore the default.'),
					inputAttrs: { value: this.sidebarNames[path] ?? defaultName, maxlength: 64, required: false },
					confirmText: this.$t('Rename'),
					cancelText: this.$t('Cancel'),
					trapFocus: true,
					onConfirm: name => this.$store.commit('SET_SIDEBAR_NAME', { path, name, defaultName }),
				})
			} else if (action === 'unpin') {
				return this.unpin(item.path)
			}
		},

		async unpin(path) {
			this.unpinPending = true
			try {
				await pinItem(this, { path }, false)
			} finally {
				this.unpinPending = false
			}
		},

		checkSharevisibility(item) {
			const extensions = item.extensions
			return extensions?.samba_shared === true || extensions?.share?.shared === 'true'
		},

	},
}
</script>

<style lang="scss" scoped>
.sidebar-drag-ghost {
	opacity: 0.4;
}
</style>
