<template>
	<draggable v-if="!$standaloneFiles || sidebarItems.length" v-model="sidebarItems" :animation="180" :delay="160" :delay-on-touch-only="true"
		class="ul" ghost-class="sidebar-drag-ghost" item-key="path" @start="closePinMenu">
		<template #item="{ element: item }">
			<tree-list-item :is-active="isActive" :is-folder="item.type !== 'file'" :is-share="checkSharevisibility(item)" :item="item"
				:aria-haspopup="item.starred ? 'menu' : null" :role="item.starred ? 'link' : null"
				:tabindex="item.starred ? 0 : null" icon-color="casa-color-blue"
				@contextmenu="openPinMenu($event, item)" @keydown.context-menu="openPinMenu($event, item)"
				@keydown.shift.f10="openPinMenu($event, item)" />
		</template>
	</draggable>
	<sidebar-context-menu ref="pinMenu" :actions="[{ id: 'unpin', label: $t('Unpin') }]" :label="$t('Pinned')" @select="unpin" />
</template>

<script>
import draggable from 'vuedraggable'
import { pinItem, reportFileError } from '../fileOperations'
import { accountFolderItems, homeFolders } from '../fileRoot.js'
import SidebarContextMenu from './SidebarContextMenu.vue'
import TreeListItem from './TreeListItem.vue'
import { SIDEBAR_ORDER_STORAGE_KEY, checkStarred, orderSidebarItems, saveSidebarOrder, savedSidebarOrder } from './starred.js'
import { mixin } from '@/mixins/mixin'
import events from '@/events/events'

export default {
	mixins: [mixin],
	inject: ['filePanel'],
	components: {
		SidebarContextMenu,
		Draggable: draggable,
		TreeListItem,
	},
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
			pinPath: '',
			unpinPending: false,
			pinRequest: 0,
			folderRequest: 0,
			disposed: false,
		}
	},
	computed: {
		initFolders() {
			return homeFolders(this.filePanel.rootPath || '/DATA')
		},
		// an account sees its folders, in place of Root and the home folders
		accountItems() {
			return this.filePanel.accountFolders ? accountFolderItems(this.filePanel.accountFolders.folders) : null
		},
		sidebarItems: {
			get() {
				if (this.$standaloneFiles) {
					const isPin = item => !this.filePanel.standaloneMountPoints.includes(item.path)
					return orderSidebarItems([], this.starredList.filter(isPin), this.sidebarOrder)
				}
				const folders = this.accountItems || [...this.rootDataList, ...this.dataList]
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
			this.pinPath = item.path
			this.$refs.pinMenu.open(event)
		},

		closePinMenu() {
			this.$refs.pinMenu?.close()
		},

		async unpin() {
			this.closePinMenu()
			this.unpinPending = true
			try {
				await pinItem(this, { path: this.pinPath }, false)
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
