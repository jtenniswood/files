<template>
	<div :class="containerClass">
		<div class="modal-card">
			<!-- Modal-Card Body Start -->
			<section class="modal-card-body is-flex">
				<!-- Viewer Start -->
				<transition name="c-zoom-in">
					<component :is="panelType" v-if="isShowDetial" ref="previewPanel" :item="currentItem" :list="listData" v-bind="viewerProps"
						@close="isShowDetial = false; isModalOpen = false;"></component>
				</transition>
				<!-- Viewer End -->

				<!-- NavBar Start -->
				<Teleport to="body" :disabled="!$standaloneFiles || !isMobile">
					<b-sidebar ref="sidebar" v-model="isSideBarOpen"
						:class="{ 'files-floating-sidebar': $standaloneFiles, 'files-sidebar-resizing': sidebarDrag }"
						:style="canResizeSidebar ? { '--files-sidebar-width': `${sidebarWidth}px` } : null"
						:overlay="isMobile" :position="sideBarPosition"
						fullheight>
						<div :id="$standaloneFiles ? sidebarId : undefined" :class="{ 'files-sidebar-resizable': canResizeSidebar }"
							class="nav-bar is-flex is-flex-direction-column">
							<div class="is-flex-grow-1 is-flex-shrink-1 nav-bar-top scrollbars-light">
								<!-- Files Start -->
								<div class="files-section">
									<!--  storage settings requirement document -->
									<div class="files-sidebar-header is-flex is-align-items-center pt-3">
										<div class="is-flex-grow-1">
											<h3 class="title is-3 mb-0 pb-3 pt-3 has-text-left">
												{{ $t("Files") }}
											</h3>
										</div>
										<button v-if="$standaloneFiles && smbDrives" :aria-label="$t('Add SMB share')"
											:title="$t('Add SMB share')" class="files-add-smb is-flex-shrink-0"
											type="button" @click="showSmbDrives">
											<b-icon aria-hidden="true" icon="plus" />
										</button>
										<div v-show="hasMergerFunction && !isAccount" class="is-flex-shrink-0 mr-5 is-clickable"
											@click="showStorageSettingsModal">
											<b-icon custom-size="mdi-18px" icon="cog-outline"></b-icon>
										</div>
									</div>
									<div class="list-container scrollbars-light pt-0 is-flex-grow-1">
										<tree-list :auto-load="true" :is-active="pageType == `file`"
											:path="rootPath"></tree-list>
										<standalone-mount-list v-if="$standaloneFiles" :is-active="pageType === 'file'"
											:paths="standaloneMountPoints" :smb-drives="smbDrives ?? []" @smb-change="updateSmbDrives" />
									</div>
								</div>
								<!-- Files End -->

								<!-- Mounted Start: the drives of the box, the owner's -->
								<div v-if="!isAccount && !$standaloneFiles" class="mounted-section">
									<div class="is-flex is-align-items-center">
										<div class="is-flex-grow-1">
											<h3 class="title is-3 mb-0 pb-3 pt-3 has-text-left">
												{{ $t("Location") }}
											</h3>
										</div>
										<div class="is-flex-shrink-0 mr-5">
											<mount-action-button></mount-action-button>
										</div>
									</div>

									<div class="list-container pt-0 is-flex-grow-1">
										<mount-list :auto-load="true"
											:has-merger-function="hasMergerFunction" :is-active="pageType == `file`"
											:path="rootPath"></mount-list>
									</div>
								</div>
								<!-- Mounted End -->
							</div>

							<!-- Bottom Action Start -->
							<!-- Device transfers and shares are available to the owner. -->
							<div v-if="!isAccount || $standaloneFiles" :class="{ 'files-compact-icons': $standaloneFiles }" class="bottom-area">
								<drop-entry-button v-if="!$standaloneFiles" :active="pageType == `drop`" :title="$t('FilesDrop')"
									@open="showDropPage"></drop-entry-button>
								<share-entry-button v-if="!$standaloneFiles" :active="pageType == `share`"
									@open="showSharedList"></share-entry-button>
								<RouterLink v-if="$standaloneFiles" :to="{ name: 'settings', query: $route.query }"
									class="is-flex list-item new-list-item" @click="hideMobileSidebar">
									<div class="cover mr-2 is-flex-shrink-0 is-flex is-align-items-center">
										<b-icon aria-hidden="true" icon="settings-outline" pack="casa" />
									</div>
									<div><span>{{ $t('Settings') }}</span></div>
								</RouterLink>
								<button v-if="$standaloneFiles" class="is-flex list-item new-list-item files-sidebar-button"
									type="button" :disabled="isSigningOut" @click="signOut">
									<span class="cover mr-2 is-flex-shrink-0 is-flex is-align-items-center">
										<svg aria-hidden="true" fill="none" height="24" stroke="currentColor" stroke-linecap="round"
											stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24" width="24">
											<path d="M11 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6M10 12h11m-4-4 4 4-4 4" />
										</svg>
									</span>
									<span>Sign out</span>
								</button>
							</div>
							<!-- Bottom Action End -->
							<div v-if="canResizeSidebar" class="files-sidebar-resize-edge"
								role="separator" tabindex="0" aria-orientation="vertical" :aria-label="$t('Resize sidebar')"
								:aria-controls="sidebarId" :aria-valuemin="sidebarMinWidth" :aria-valuemax="sidebarMaxWidth"
								:aria-valuenow="sidebarWidth" @keydown="resizeSidebarWithKeyboard"
								@pointerdown="startSidebarResize" @pointermove="moveSidebarResize" @pointerup="finishSidebarResize"
								@pointercancel="cancelSidebarResize" @lostpointercapture="cancelSidebarResize" />
						</div>
					</b-sidebar>
				</Teleport>
				<!-- NavBar Start -->

				<!-- Main Content Start -->
				<template v-if="pageType == `file`">
					<div class="content is-flex-grow-1" :aria-busy="isLoading">
						<uploader ref="uploader" :options="options" :style="{ '--file-icon-size': `${iconSize}px` }" class="uploader-example">
							<uploader-unsupport></uploader-unsupport>
							<!-- Header Start -->
							<header :class="{ 'is-flex-wrap-wrap': isMobile }" class="modal-card-head files-folder-header">
								<div id="bread-container" class="is-flex-grow-1 is-flex breadcrumb-container">
									<!-- SideBar Button Start -->
									<sidebar-menu-button></sidebar-menu-button>
									<!-- SideBar Button End -->
									<file-breadcrumb v-if="!isMobile"></file-breadcrumb>
									<!-- <b-input placeholder="Search in folder..." size="is-small" rounded></b-input> -->
								</div>
								<div class="is-flex is-align-items-center">
									<!-- Paste Button Start -->
									<b-button v-if="hasPasteData && canChangeHere" :label="$t('Paste')" :loading="isPasting" class="mr-3"
										icon-left="content-paste" rounded size="is-small" type="is-success"
										@click="paste('overwrite')" />
									<!-- Paste Button End -->

									<!-- Operation Status Start -->
									<operation-status-bar v-if="!$standaloneFiles"></operation-status-bar>
									<!-- Operation Status End -->

									<div v-if="allListData.length > 0" :class="{ 'files-compact-icons': $standaloneFiles }"
										class="is-flex is-align-items-center is-flex-shrink-0">
										<b-tooltip v-if="!$standaloneFiles" :label="showHiddenFilesLabel" position="is-left" type="is-dark">
											<p :aria-label="showHiddenFilesLabel" :aria-pressed="showHiddenFiles"
												class="is-clickable none-line-height mr-3" role="button" tabindex="0"
												@keydown.enter.prevent="toggleHiddenFiles" @keydown.space.prevent="toggleHiddenFiles"
												@click="toggleHiddenFiles">
												<span aria-hidden="true" class="file-view-icon">{{ hiddenFilesIcon }}</span>
											</p>
										</b-tooltip>
										<b-dropdown position="is-bottom-left" animation="fade1" aria-role="menu" class="file-dropdown mr-3">
											<template #trigger>
												<b-tooltip :label="$t('Sort by')" position="is-left" type="is-dark">
													<p :aria-label="$t('Sort by')" class="is-clickable none-line-height" role="button" tabindex="0">
														<span aria-hidden="true" class="file-view-icon">sort</span>
													</p>
												</b-tooltip>
											</template>
											<b-dropdown-item v-for="option in sortOptions" :key="option.sort"
												:aria-current="$store.state.sort === option.sort ? 'true' : null" aria-role="menuitem"
												@click="pickSort(option.sort)">
												{{ $t(option.text) }}
												<span v-if="$store.state.sort === option.sort" class="ml-1">{{ $store.state.order === 'asc' ? '↑' : '↓' }}</span>
											</b-dropdown-item>
										</b-dropdown>
										<b-tooltip :label="$t('Change View')" position="is-left" type="is-dark">
											<p :aria-label="$t('Change View')" class="is-clickable none-line-height" role="button" tabindex="0"
												@keydown.enter.prevent="changeView" @keydown.space.prevent="changeView" @click="changeView">
												<span aria-hidden="true" class="file-view-icon">{{ viewIcon }}</span>
											</p>
										</b-tooltip>
									</div>

									<!--  Close Button Start -->
									<div v-if="!$standaloneFiles"
										class="is-flex is-align-items-center modal-close-container modal-close-container-line">
										<NewTabButton :params="{ path: currentPath }" class="mr-2" page="files" />
										<div class="close-button" @click="$emit('close')">
											<b-icon icon="close-outline" pack="casa"></b-icon>
										</div>
									</div>
									<!--  Close Button End -->
								</div>
								<div v-if="isMobile" class="pt-2" style="width: 100%">
									<file-breadcrumb></file-breadcrumb>
								</div>
							</header>

							<!-- Header End -->

							<!-- Tool Bar Start -->
							<div v-if="allListData.length > 0" :inert="isLoading || undefined"
								class="tool-bar is-flex mb-2 mt-2 is-flex-shrink-0">
								<div class="is-flex-grow-1 has-text-left is-flex is-align-items-center">
									<b-field class="ml-1 is-flex is-size-14px mb-0" expanded>
										<b-checkbox v-model="isSelectAll" :class="selectState" size="is-small"
											@update:model-value="handleSelect">
											{{
												selectState != "none"
													? $t("select-items", selectLabel)
													: $t("total-items", selectLabel)
											}}
										</b-checkbox>
									</b-field>
								</div>
							</div>
							<!-- Tool Bar End -->

							<!-- List View Start -->
							<div id="dropTarget" :inert="isLoading || undefined" class="is-flex-grow-1 is-flex over is-justify-content-center">
								<!-- Drag and Drop Mask Start -->
								<Transition name="fade1">
									<div v-if="isDragIn && canChangeHere"
										class="drag-mask is-flex is-align-items-flex-end is-flex-direction-row">
										<div class="mb-6">
											<div class="upload-icon">
												<b-icon icon="arrow-up" size="is-medium" type="is-white"></b-icon>
											</div>
											<p class="has-text-primary">
												{{ $t("Upload to") }} {{ currentPathName }}
											</p>
										</div>
									</div>
								</Transition>
								<!-- Drag and Drop Mask End -->

								<component :is="listView" :key="listedPath" :list-data="listData" :is-loading="isLoading" class="files-listing"
									@change="handleListChange" @gotoFolder="getFileList" @reload="reload" @reorder="setSort"
									@showDetailModal="showDetailModal">
									<empty-holder v-if="isEmpty" @newFile="showNewFileModal"
										@newFolder="showNewFolderModal"></empty-holder>
									<error-holder v-else :error="errorMsg"></error-holder>
								</component>
								<b-loading v-if="isLoading" :model-value="true" :is-full-page="false" class="folder-loading">
									<b-image :src="require('@/assets/img/loading/waiting.svg')" alt="" class="is-100x100" />
								</b-loading>
							</div>
							<!-- List View End -->

							<footer v-if="$store.state.isViewGird" class="icon-size-footer">
								<input v-model.number="iconSize" :aria-label="$t('Icon size')" :title="$t('Icon size')"
									class="icon-size-slider" type="range" min="64" max="256" step="8">
							</footer>

							<!-- Upload List Start -->
							<Transition name="up-fade">
								<div v-show="showUploadList" class="upload-list">
									<b-collapse v-model="openUploadList" animation="slide1"
										aria-id="contentIdForA11y3" class="card">
										<template #trigger>
											<div :aria-expanded="openUploadList" aria-controls="contentIdForA11y3"
												class="card-header" role="button">
												<p class="card-header-title">
													<b-icon :icon="openUploadList ? 'down-outline' : 'up-outline'
													" pack="casa" class="mr-2"></b-icon>
													{{ $t(uploaderListHeaderText) }}
												</p>
												<a class="card-header-icon" @click.prevent="closeUploaderList">
													<b-icon icon="close-outline" pack="casa"></b-icon>
												</a>
											</div>
										</template>

										<div class="card-content scrollbars-light">
											<div class="content">
												<uploader-list></uploader-list>
											</div>
										</div>
									</b-collapse>
								</div>
							</Transition>
							<!-- Upload List End -->
						</uploader>
						<!-- Toolbar Start -->
						<operation-toolbar v-model="isToolbarShow" :can-change="canChangeHere" @close="handleClose" @copy="handleCopy"
							@download="handleDownload" @move="handleMove" @remove="handleRemove"></operation-toolbar>
						<!-- Toolbar End -->
					</div>
				</template>

				<!-- Share Page Start -->
				<template v-else-if="pageType == `share`">
					<share-list-page ref="shareList" @close="$emit('close')"></share-list-page>
				</template>
				<!-- Share Page End -->

				<!-- Drop Page Start -->
				<template v-else-if="pageType == `drop`">
					<drop-page @close="$emit('close')"></drop-page>
				</template>
				<!-- Drop Page End -->

				<!-- Main Content End -->
			</section>
			<!-- Modal-Card Body End -->
		</div>
	</div>
</template>

<script>
import { useLocalStorage, useWindowSize } from '@vueuse/core'
import { defineAsyncComponent, useId } from 'vue'
import dropRight from 'lodash/dropRight'
import escape from 'lodash/escape'

import { deleteItem, hasPasteData, operate, transferFiles } from './fileOperations'
import { parentOf } from './sidebar/starred.js'
import TreeList from './sidebar/TreeList.vue'
import MountList from './sidebar/MountList.vue'
import StandaloneMountList from './sidebar/StandaloneMountList.vue'
import ShareEntryButton from './shared/ShareEntryButton.vue'
import ShareListPage from './shared/ShareListPage.vue'

import SelectShareModal from './shared/SelectShareModal.vue'
import ShareDetial from './shared/ShareDetial.vue'

import GirdView from './components/GirdView.vue'
import ListView from './components/ListView.vue'
import FileBreadcrumb from './components/FileBreadcrumb.vue'
import EmptyHolder from './components/EmptyHolder.vue'
import ErrorHolder from './components/ErrorHolder.vue'
import SidebarMenuButton from './components/SidebarMenuButton.vue'

import DetailModal from './modals/DetailModal.vue'
import NewFolderModal from './modals/NewFolderModal.vue'
import NewFileModal from './modals/NewFileModal.vue'
import RenameModal from './modals/RenameModal.vue'
import SmbDrivesModal from './modals/SmbDrivesModal.vue'

import Uploader from './uploader/components/uploader.vue'
import UploaderUnsupport from './uploader/components/unsupport.vue'
import UploaderList from './uploader/components/list.vue'
import OperationToolbar from './components/OperationToolbar.vue'
import OperationStatusBar from './components/OperationStatusBar.vue'
import MountActionButton from './components/MountActionButton.vue'
// storage settings requirement document
import DropEntryButton from './drop/DropEntryButton.vue'
import { FILE_ROOTS_TIMEOUT_MS, accountFoldersFrom, canChangeIn, fileRootFrom, withTimeout } from './fileRoot.js'
import MergeStorages from '@/components/Storage/MergeStorages.vue'

// Drop
import events from '@/events/events'
import VueBreakpointMixin from '@/mixins/breakpoint'
import { filterHiddenFiles, sortFiles } from '@/mixins/file_utils'
import { mixin } from '@/mixins/mixin'
import NewTabButton from '@/components/basicComponents/NewTabButton.vue'
import { filesAccountRequest, filesSessionExpired } from '@/service/filesAccounts'

const fileMoveDragType = 'application/x-files-move'
const sidebarDefaultWidth = 240
const sidebarMinWidth = 192
const sidebarKeyboardStep = 16

function isTextInput(event) {
	return event.target?.closest?.('input, textarea, [contenteditable]') != null
}

export default {
	name: 'file-panel',
	mixins: [mixin, VueBreakpointMixin],
	provide() {
		return {
			filePanel: this,
		}
	},
	components: {
		NewTabButton,
		ListView,
		GirdView,
		FileBreadcrumb,
		TreeList,
		Uploader,
		UploaderUnsupport,
		UploaderList,
		CodeEditor: defineAsyncComponent(() => import('./viewers/CodeEditor.vue')),
		VideoPlayer: defineAsyncComponent(() => import('./viewers/VideoPlayer.vue')),
		ImageViewer: defineAsyncComponent(() => import('./viewers/ImageViewer.vue')),
		DocViewer: defineAsyncComponent(() => import('./viewers/DocViewer.vue')),
		ExcelViewer: defineAsyncComponent(() => import('./viewers/ExcelViewer.vue')),
		PdfViewer: defineAsyncComponent(() => import('./viewers/PdfViewer.vue')),
		StlViewer: defineAsyncComponent(() => import('./viewers/StlViewer.vue')),
		PsdViewer: defineAsyncComponent(() => import('./viewers/PsdViewer.vue')),
		EmptyHolder,
		ErrorHolder,
		OperationToolbar,
		RenameModal,
		OperationStatusBar,
		// Shared
		ShareEntryButton,
		ShareListPage,
		MountList,
		StandaloneMountList,
		MountActionButton,
		// Drop
		DropPage: defineAsyncComponent(() => import('./drop/DropPage.vue')),
		DropEntryButton,
		SidebarMenuButton,
	},
	setup() {
		const iconSize = useLocalStorage('casaos-filebrowser-icon-size', 96)
		const savedSidebarWidth = useLocalStorage('files-sidebar-width', sidebarDefaultWidth)
		const { width: viewportWidth } = useWindowSize()
		const sidebarId = useId()
		return { iconSize, savedSidebarWidth, sidebarId, sidebarMinWidth, viewportWidth }
	},
	data() {
		return {
			isCreated: false,
			isUnmounted: false,
			folderRequest: 0,
			isLoading: true,
			isModalOpen: false,
			isDragIn: false,
			draggedFiles: [],
			moveTarget: null,
			isMovingFiles: false,
			isPasting: false,
			isSigningOut: false,
			isShowDetial: false,
			isSideBarOpen: false,
			sidebarDrag: null,
			pageType: 'file',
			panelType: null,
			viewerProps: {},
			currentItem: null,
			rootPath: '/DATA',
			fileRootReady: false,
			mountPoints: [],
			smbDrives: null,
			// the folders given to an account and the ones it may write (CasaOS#168); null for the owner
			accountFolders: null,
			currentPath: '',
			currentPathName: '',
			listedPath: '',
			isViewGird: true,
			sortOptions: [
				{ sort: 'name', text: 'File name' },
				{ sort: 'date', text: 'Date Modified' },
				{ sort: 'size', text: 'Size' },
				{ sort: 'format', text: 'Type' },
			],
			allListData: [],
			listData: [],
			selectedArray: [],
			file: null,
			timeout: null,
			uploadPercentage: 0,
			uploaderInstance: {},
			selectState: 'none',
			isSelectAll: false,
			selectLabel: {},
			isToolbarShow: false,
			isEmpty: true,
			errorMsg: '',

			attrs: {
				accept: '*',
			},
			// Uploader List
			showUploadList: false,
			openUploadList: true,
			uploaderListHeaderText: 'Uploading',
			hasMergerFunction: false,
		}
	},
	async created() {
		this.options = {
			target: this.getTargetUrl(),
			testChunks: false,
			uploadMethod: 'POST',
			...(this.$standaloneFiles && {
				method: 'octet',
				chunkSize: Number.MAX_SAFE_INTEGER,
				maxChunkRetries: 0,
			}),
			successStatuses: [200, 201, 202, 2002],
			// 403: a folder an account may only read, or one it was not given
			permanentErrors: [403, 404, 409, 415, 500, 501],
			allowDuplicateUploads: true,
			headers: {
				...(!this.$standaloneFiles && { Authorization: this.token }),
			},
			query: (file) => {
				return {
					path: file.targetPath,
				}
			},
			// generateUniqueIdentifier: nanoid(),
			// chunkSize: 1024 * 1024 * 1024 * 1024 * 1024,
			// forceChunkSize: true,
		}
		// get merge info: the storage settings are the owner's
		if (this.$standaloneFiles || !this.$store.getters.canWrite)
			return
		try {
			const hasMergeState = await this.$api.local_storage
				.getMergerfsInfo()
				.then(res => res.status)
			this.hasMergerFunction = hasMergeState == 200
		} catch (e) {
			console.error(e)
		}
	},

	computed: {
		standaloneMountPoints() {
			return [...new Set([...this.mountPoints, ...(this.smbDrives ?? []).map(drive => drive.path)])]
		},
		hasPasteData,
		// an account given folders, not the owner: Files shows its folders only
		isAccount() {
			return this.accountFolders !== null
		},
		// what is shown may be changed: anywhere by the owner, in a writable folder by an account
		canChangeHere() {
			return !(this.$standaloneFiles && this.currentPath === '/smb') && canChangeIn(this.currentPath, this.accountFolders)
		},
		viewIcon() {
			return this.$store.state.isViewGird
				? 'grid_view'
				: 'format_list_bulleted'
		},
		showHiddenFiles() {
			return this.$store.state.showHiddenFiles
		},
		hiddenFilesIcon() {
			return this.showHiddenFiles ? 'visibility_off' : 'visibility'
		},
		showHiddenFilesLabel() {
			return this.$t(this.showHiddenFiles ? 'Hide hidden files' : 'Show hidden files')
		},
		listView() {
			return this.$store.state.isViewGird ? 'gird-view' : 'list-view'
		},
		isFilesTab() {
			return this.$route.name === 'files' || this.$route.name === 'Files'
		},
		routeFolder() {
			const path = this.$route.query?.path
			return typeof path === 'string' && path ? path : this.rootPath
		},
		containerClass() {
			return this.isFilesTab ? 'file-panel full-screen ' : ''
		},
		sideBarPosition() {
			return this.isMobile ? 'fixed' : 'static'
		},
		canResizeSidebar() {
			return this.$standaloneFiles && !this.isMobile
		},
		sidebarMaxWidth() {
			return Math.max(sidebarMinWidth, Math.min(480, Math.floor(this.viewportWidth / 2)))
		},
		sidebarWidth() {
			return this.clampSidebarWidth(this.sidebarDrag?.width ?? this.savedSidebarWidth)
		},
		token() {
			return (
				this.$store.state.access_token || localStorage.getItem('access_token')
			)
		},
	},
	watch: {
		$route() {
			if (this.isFilesTab && this.fileRootReady && this.routeFolder !== this.currentPath) {
				this.getFileList(this.routeFolder, { history: null })
			}
		},
		showHiddenFiles() {
			this.clearSelection()
			this.updateVisibleList()
			this.handleListChange(this.listData)
		},
		'$store.state.access_token': {
			handler(val) {
				this.options.headers.Authorization = val
			},
			deep: true,
		},
		pageType(val) {
			if (val === 'file')
				this.$nextTick(this.beforeInit)
			else
				this.destroyedAction()
		},
		isMobile(val) {
			if (val) {
				this.sidebarDrag = null
				this.isSideBarOpen = false
			} else {
				this.isSideBarOpen = true
			}
		},
	},

	mounted() {
		// everything that listens is set up now; only the first folder waits for the root
		if (this.pageType == 'file') {
			this.beforeInit()
		}

		this.isSideBarOpen = !this.isMobile

		this.$EventBus.$on(events.GOTO, this.goToFolder)
		this.$EventBus.$on(events.SELECT_SHARE, this.handleSelectShare)
		this.$EventBus.$on(events.UN_SHARE, this.handleUnShare)
		this.$EventBus.$on(events.SHOW_FILES_SIDEBAR, this.handleShowSideBar)
		this.$EventBus.$on(events.HIDE_FILES_SIDEBAR, this.handleHideSideBar)

		this.openFirstFolder()
	},
	// Settings keeps Files mounted so uploads can continue in the background.
	activated() {
		if (this.pageType === 'file')
			this.listenForShortcuts()
	},
	deactivated() {
		this.sidebarDrag = null
		this.removeShortcuts()
	},
	beforeUnmount() {
		this.isUnmounted = true
		this.$EventBus.$off(events.GOTO, this.goToFolder)
		this.$EventBus.$off(events.SELECT_SHARE, this.handleSelectShare)
		this.$EventBus.$off(events.UN_SHARE, this.handleUnShare)
		this.$EventBus.$off(events.SHOW_FILES_SIDEBAR, this.handleShowSideBar)
		this.$EventBus.$off(events.HIDE_FILES_SIDEBAR, this.handleHideSideBar)
		this.destroyedAction()
	},

	methods: {
		operate,
		deleteItem,
		transferFiles,

		async signOut() {
			this.isSigningOut = true
			try {
				await filesAccountRequest('logout', { method: 'POST' })
				window.dispatchEvent(new Event(filesSessionExpired))
				await this.$router.replace({ name: 'files' })
			} catch (error) {
				this.$buefy.toast.open({ message: escape(error.message), type: 'is-danger' })
			} finally {
				this.isSigningOut = false
			}
		},

		/*************************************************
		 * PART 0  Self
		 **************************************************/

		goToFolder(event) {
			this.getFileList(event.path)
		},

		beforeInit() {
			this.setUploaderOpts()
			this.listenForShortcuts()
		},

		listenForShortcuts() {
			document.addEventListener('contextmenu', this.hideContextMenu)
			document.addEventListener('keyup', this.handleKeyUp)
			document.addEventListener('paste', this.handlePaste)
		},

		removeShortcuts() {
			document.removeEventListener('contextmenu', this.hideContextMenu)
			document.removeEventListener('keyup', this.handleKeyUp)
			document.removeEventListener('paste', this.handlePaste)
		},

		handleKeyUp(event) {
			if (event.target?.closest?.('.dialog'))
				return
			if (event.code === 'Escape' && this.isShowDetial) {
				if (this.$refs.previewPanel?.close) {
					this.$refs.previewPanel.close()
				} else {
					this.isShowDetial = false
					this.isModalOpen = false
				}
			} else if (event.code === 'Backspace' && !isTextInput(event)) {
				this.backLevel()
			}
		},

		handlePaste(event) {
			if (!this.isShowDetial && !this.isModalOpen && !this.isPasting && !isTextInput(event))
				this.paste('overwrite')
		},

		destroyedAction() {
			this.folderRequest++
			this.removeShortcuts()
			clearTimeout(this.timeout)
			clearTimeout(this.diskReloadTimer)
			for (const name of [
				'fileAdded',
				'dragover',
				'uploadStart',
				'complete',
			])
				this.uploaderInstance.off?.(name)
			if (this.pageType === 'file')
				this.$store.commit('SET_OPERATE_OBJECT', null)
		},

		showSharedList() {
			this.pageType = 'share'
			this.hideMobileSidebar()
		},

		showDropPage() {
			this.pageType = 'drop'
			this.hideMobileSidebar()
		},

		async openFirstFolder() {
			await this.resolveFileRoot()
			// A closed panel or an explicit navigation takes precedence over startup.
			if (this.isUnmounted || this.folderRequest) {
				return
			}
			this.init()
			this.$EventBus.$emit(events.RELOAD_FILE_LIST)
			// Set the starting folder on the existing entry.
			if (this.isFilesTab) {
				this.getFileList(this.routeFolder, { history: 'replace' })
			}
		},

		async resolveFileRoot() {
			try {
				const res = await withTimeout(this.$api.file.getRoots(), FILE_ROOTS_TIMEOUT_MS)
				const data = res?.data?.data
				this.accountFolders = accountFoldersFrom(data)
				this.rootPath = this.accountFolders ? (this.accountFolders.folders[0] || '/') : fileRootFrom(data?.roots)
				if (this.$standaloneFiles) {
					this.mountPoints = data?.mount_points ?? []
					this.smbDrives = data?.smb_drives ?? null
				}
			} catch {
				this.rootPath = '/DATA'
			}
			this.fileRootReady = true
		},

		/**
		 * @description: Init Funtion
		 * @return {*}
		 */
		init(path) {
			const initPath = typeof path === 'string' && path
				? path
				: this.rootPath
			if (this.isCreated) {
				this.getFileList(initPath)
			} else {
				this.isCreated = true
			}
		},

		/**
		 * @description: Get File Tree List
		 * @param {string} path
		 * @return {*}
		 */
		async getFileList(path, { history = 'push' } = {}) {
			// Reloads of the same path can also finish out of order.
			const request = ++this.folderRequest
			this.clearFileDrag()
			this.isLoading = true
			this.pageType = 'file'
			const folderChanged = path !== this.currentPath
			if (folderChanged) {
				this.clearSelection()
			}
			this.currentPath = path
			this.currentPathName = path.split('/').pop()
			this.$store.commit('SET_CURRENT_PATH', path)
			this.hideMobileSidebar()
			if (folderChanged && this.isFilesTab && history) {
				const { name, query, hash } = this.$route
				this.$router[history]({ name, query: { ...query, path }, hash }).catch(error => console.error(error))
			}

			try {
				const { data } = await this.$api.folder.getList(path)
				if (request !== this.folderRequest)
					return
				if (Number(data.success) !== 200)
					throw new Error(data.message || this.$t('Something went wrong'))
				this.allListData = data.data.content.map(item => ({ ...item, isSelected: false }))
				this.updateVisibleList()
				this.errorMsg = ''
				this.isEmpty = true
			} catch (error) {
				if (request !== this.folderRequest)
					return
				this.isEmpty = false
				this.allListData = []
				this.listData = []
				this.errorMsg = error.response?.data?.data || error.message || this.$t('Something went wrong')
			}
			this.listedPath = path
			this.isLoading = false
			this.handleListChange(this.listData)
		},

		/**
		 * @description: Reload current folder
		 * @return {*}
		 */
		reload() {
			this.getFileList(this.$store.state.currentPath)
			this.$EventBus.$emit(events.RELOAD_FILE_LIST)
		},

		/**
		 * @description: Change View List/Gird
		 * @return {*}
		 */
		// Sorts the folder on screen and keeps the choice for the next visit.
		setSort({ sort, order }) {
			this.$store.commit('SET_FILE_SORT', { sort, order })
			this.updateVisibleList()
		},

		// From the toolbar menu: the field already in use flips its order, another starts A to Z (newest first for dates).
		pickSort(sort) {
			const { sort: current, order } = this.$store.state
			if (sort === current)
				this.setSort({ sort, order: order === 'asc' ? 'desc' : 'asc' })
			else
				this.setSort({ sort, order: sort === 'date' ? 'desc' : 'asc' })
		},

		changeView() {
			this.isViewGird = !this.$store.state.isViewGird
			this.$store.commit('SET_IS_VIEW_GRID', this.isViewGird)
		},

		/**
		 * @description: Apply the hidden-file preference to the current folder.
		 * @return {*}
		 */
		updateVisibleList() {
			const visibleList = filterHiddenFiles(this.allListData, this.showHiddenFiles)
			this.listData = sortFiles(visibleList, this.$store.state.sort, this.$store.state.order)
		},

		/**
		 * @description: Reset selection state after changing the visible list.
		 * @return {*}
		 */
		clearSelection() {
			this.allListData.forEach((item) => {
				item.isSelected = false
			})
			this.selectedArray = []
			this.selectState = 'none'
			this.selectLabel = { num: this.listData.length }
			this.isSelectAll = false
			this.isToolbarShow = false
		},

		/**
		 * @description: Toggle visibility of dot-prefixed files and folders.
		 * @return {*}
		 */
		toggleHiddenFiles() {
			this.$store.commit('SET_SHOW_HIDDEN_FILES', !this.showHiddenFiles)
		},

		/**
		 * @description: Handle Select All Action
		 * @param {*} bool
		 * @return {*}
		 */
		handleSelect(bool) {
			this.listData.forEach((item) => {
				item.isSelected = bool
			})
			this.handleListChange(this.listData)
		},

		/**
		 * @description: Handle List data change (Selected State)
		 * @param {*} list
		 * @return {*}
		 */
		handleListChange(list) {
			this.selectedArray = list.filter((item) => {
				return item.isSelected
			})
			if (this.selectedArray.length == list.length && list.length > 0) {
				this.selectState = 'all'
				this.isSelectAll = true
				this.selectLabel = { num: list.length }
				this.isToolbarShow = true
			} else if (
				this.selectedArray.length < list.length
				&& this.selectedArray.length > 0
			) {
				this.selectState = 'part'
				this.isSelectAll = false
				this.selectLabel = { num: this.selectedArray.length }
				this.isToolbarShow = true
			} else {
				this.selectState = 'none'
				this.isSelectAll = false
				this.selectLabel = { num: list.length }
				this.isToolbarShow = false
			}
		},

		/**
		 * @description: Handle Backspace Event Back to upper level
		 * @return {*}
		 */
		backLevel() {
			if (this.isModalOpen)
				return false
			const pathArr = this.$store.state.currentPath.substr(1).split('/')
			if (pathArr.length == 1) {
				return false
			}
			const newPath = `/${dropRight(pathArr).join('/')}`
			this.getFileList(newPath)
		},

		canDragFile(item) {
			return this.$standaloneFiles && !this.isLoading && !this.isMovingFiles && !this.isPasting && this.canChangeHere
				&& item.write !== false && !this.standaloneMountPoints.includes(item.path)
		},

		startFileDrag(event, item) {
			if (!this.$standaloneFiles)
				return
			const items = item.isSelected && this.selectedArray.length ? this.selectedArray : [item]
			if (!items.every(entry => this.canDragFile(entry))) {
				event.preventDefault()
				return
			}
			event.dataTransfer.clearData()
			event.dataTransfer.setData(fileMoveDragType, 'move')
			event.dataTransfer.effectAllowed = 'move'
			this.draggedFiles = items
		},

		clearFileDrag() {
			this.draggedFiles = []
			this.moveTarget = null
		},

		canDropFiles(event, target) {
			return this.draggedFiles.length > 0 && event.dataTransfer.types.includes(fileMoveDragType)
				&& target.is_dir !== false && target.type !== 'file' && !target.unavailable
				&& target.write !== false && target.entry?.write !== false && canChangeIn(target.path, this.accountFolders)
				&& this.draggedFiles.every(({ path }) => target.path !== parentOf(path)
					&& target.path !== path && !target.path.startsWith(`${path}/`))
		},

		showMoveTarget(event, target) {
			if (!this.canDropFiles(event, target))
				return
			event.preventDefault()
			event.stopPropagation()
			event.dataTransfer.dropEffect = 'move'
			this.moveTarget = target.path
		},

		leaveMoveTarget(event, path) {
			if (this.moveTarget === path && !event.currentTarget.contains(event.relatedTarget))
				this.moveTarget = null
		},

		async dropFiles(event, target) {
			if (!this.canDropFiles(event, target))
				return
			event.preventDefault()
			event.stopPropagation()
			const item = this.draggedFiles.map(file => ({ from: file.path }))
			this.clearFileDrag()
			await this.transferFiles({ type: 'move', to: target.path, item, style: 'skip' })
		},

		paste(style = 'overwrite') {
			const clipboard = this.$store.state.operateObject
			if (!clipboard || !this.canChangeHere || this.isLoading)
				return
			// A new copy or cut may replace the clipboard while this is running.
			return this.transferFiles({ ...clipboard, to: this.currentPath, style }, clipboard)
		},

		hideContextMenu() {
			if (this.$refs.moreBtn) {
				this.$refs.moreBtn.isActive = false
			}
		},

		/*************************************************
		 * PART 1  Uploader
		 **************************************************/

		/**
		 * @description: Get Uploader Target URL
		 * @return {*}
		 */
		getTargetUrl() {
			return `${this.$protocol}//${this.$baseURL}/v2/casaos/file/upload`
		},

		/**
		 * @description: Set Uploader Options
		 * @return {*}
		 */
		setUploaderOpts() {
			this.uploaderInstance = this.$refs.uploader.uploader
			this.assignUploadButtons()

			this.uploaderInstance.on('fileAdded', (file) => {
				file.targetPath = this.currentPath
			})

			// Drag Over
			this.uploaderInstance.on('dragover', (event) => {
				if (!event.dataTransfer.types.includes('Files')) {
					event.dataTransfer.dropEffect = 'none'
					return
				}
				this.isDragIn = true
				this.openUploadList = false
				if (this.timeout !== null) {
					clearTimeout(this.timeout)
				}
				this.timeout = setTimeout(() => {
					this.isDragIn = false
					this.timeout = null
				}, 120)
				event.stopPropagation()
				event.preventDefault()
			})

			this.uploaderInstance.on('uploadStart', () => {
				this.isDragIn = false
				this.showUploadList = true
				this.openUploadList = true
				this.uploaderListHeaderText = 'Uploading'
			})

			this.uploaderInstance.on('complete', () => {
				this.getFileList(this.currentPath)
				this.uploaderListHeaderText = 'Completed'
			})
		},

		/**
		 * @description: Close Uploader List
		 * @return {*}
		 */
		closeUploaderList() {
			this.showUploadList = false
			this.uploaderInstance.cancel()
		},

		/**
		 * @description: Assig nUpload Buttons
		 * @return {*}
		 */
		assignUploadButtons() {
			this.uploaderInstance.assignDrop(document.getElementById('dropTarget'))
		},

		/*************************************************
		 * PART 2  Modals
		 **************************************************/

		/**
		 * @description: Show Detail Modal
		 * @param {object} item
		 * @return {*}
		 */
		showDetailModal(item, { startInSource = false } = {}) {
			this.isModalOpen = true
			this.panelType = this.getPanelType(item)
			this.viewerProps = startInSource && this.panelType === 'code-editor' ? { startInSource } : {}
			if (this.panelType !== null) {
				this.currentItem = item
				this.isShowDetial = true
			} else {
				this.$buefy.modal.open({
					component: DetailModal,
					hasModalCard: true,
					customClass: 'detail-panel file-modal',
					trapFocus: true,
					canCancel: [],
					scroll: 'keep',
					animation: 'files-dialog',
					props: {
						item,
					},
					events: {
						close: () => {
							this.isModalOpen = false
						},
					},
				})
			}
		},

		updateSmbDrives(drives) {
			const disconnected = this.smbDrives?.some(({ path }) =>
				(this.currentPath === path || this.currentPath?.startsWith(`${path}/`))
				&& !drives.some(drive => drive.path === path))
			this.smbDrives = drives
			if (disconnected)
				this.getFileList(this.rootPath)
			else if (this.currentPath === '/smb')
				this.getFileList(this.currentPath)
			this.$EventBus.$emit(events.RELOAD_FILE_LIST)
		},

		showSmbDrives() {
			this.isModalOpen = true
			this.$buefy.modal.open({
				component: SmbDrivesModal,
				hasModalCard: true,
				customClass: 'file-modal',
				trapFocus: true,
				canCancel: [],
				scroll: 'keep',
				animation: 'files-dialog',
				events: {
					open: (path) => {
						this.getFileList(path)
						this.hideMobileSidebar()
					},
					change: this.updateSmbDrives,
					close: () => {
						this.isModalOpen = false
					},
				},
			})
		},

		showNewFolderModal() {
			this.openNameDialog(NewFolderModal, { currentPath: this.currentPath, rootPath: this.rootPath })
		},

		showNewFileModal() {
			this.openNameDialog(NewFileModal, { currentPath: this.currentPath })
		},

		showRenameModal(item) {
			this.openNameDialog(RenameModal, { item })
		},

		openNameDialog(component, props) {
			const path = this.currentPath
			this.isModalOpen = true
			this.$buefy.modal.open({
				component,
				props,
				hasModalCard: true,
				customClass: 'file-modal',
				trapFocus: true,
				canCancel: [''],
				scroll: 'keep',
				animation: 'files-dialog',
				events: {
					reload: () => {
						if (!this.isUnmounted && this.currentPath === path)
							this.reload()
					},
					close: () => {
						this.isModalOpen = false
					},
				},
			})
		},

		/*************************************************
		 * PART 3  Toolbar Action
		 **************************************************/

		/**
		 * @description: handle Toolbar Close
		 * @return {*}
		 */
		handleClose() {
			this.isSelectAll = false
			this.handleSelect(this.isSelectAll)
		},

		/**
		 * @description: handle Toolbar Remove
		 * @return {*}
		 */
		handleRemove() {
			this.confirmDelete(this.selectedArray, () => this.handleClose())
		},

		confirmDelete(items, afterConfirm) {
			this.$buefy.dialog.confirm({
				title: this.$t('Delete'),
				message: this.$t('The selected files and folders will be permanently deleted.'),
				confirmText: this.$t('Delete permanently'),
				type: 'is-danger',
				hasIcon: true,
				onConfirm: () => {
					const deletion = this.deleteItem(items)
					afterConfirm?.(deletion)
				},
			})
		},

		/**
		 * @description: Handle Toolbar Move
		 * @return {*}
		 */
		handleMove() {
			this.operate('move', this.selectedArray)
			this.handleClose()
		},

		/**
		 * @description: Handle Toolbar copy
		 * @return {*}
		 */
		handleCopy() {
			this.operate('copy', this.selectedArray)
			this.handleClose()
		},

		/**
		 * @description: handle Toolbar Download
		 * @return {*}
		 */
		handleDownload() {
			const downItem
				= this.selectedArray.length == 1
					? this.selectedArray[0]
					: this.selectedArray
			this.downloadFile(downItem)
			this.handleClose()
		},

		/*************************************************
		 * PART 4  Share Action
		 **************************************************/

		handleUnShare(item) {
			this.$buefy.dialog.confirm({
				title: this.$t('Unsharing Folder'),
				message: this.$t('Are you sure you want to unshare this Folder?'),
				confirmText: this.$t('UnShare'),
				cancelText: this.$t('Cancel'),
				iconPack: 'casa',
				icon: 'danger',
				type: 'is-danger',
				hasIcon: true,
				onConfirm: () => {
					this.$api.samba
						.deleteShare(item.id)
						.then(() => {
							this.reloadShare()
							this.$buefy.toast.open({
								message: this.$t('Folder unshared.'),
								type: 'is-success',
							})
						})
						.catch(() => {
							this.$buefy.toast.open({
								message: this.$t('Unshared failed.'),
								type: 'is-danger',
							})
						})
				},
			})
		},

		reloadShare() {
			switch (this.pageType) {
				case 'share':
					this.$refs.shareList.getSharedList()
					this.$EventBus.$emit(events.RELOAD_FILE_LIST)
					break
				case 'file':
					this.reload()
					break
				default:
					break
			}
		},

		handleSelectShare() {
			this.$buefy.modal.open({
				component: SelectShareModal,
				hasModalCard: true,
				customClass: 'share-detial-panel file-modal',
				trapFocus: true,
				canCancel: [''],
				scroll: 'keep',
				animation: 'files-dialog',
				events: {
					close: () => {
						// this.isModalOpen = false
					},
					reload: () => {
						this.reloadShare()
					},
				},
			})
		},
		getShareLink(item) {
			this.$buefy.modal.open({
				component: ShareDetial,
				hasModalCard: true,
				customClass: 'share-detial-panel file-modal',
				trapFocus: true,
				canCancel: [''],
				scroll: 'keep',
				animation: 'files-dialog',
				props: {
					item,
				},
			})
		},

		/*************************************************
		 * PART 5  storage settings Action
		 **************************************************/

		/*
		 * storage settings modal
		 * */
		// show storage settings modal
		async showStorageSettingsModal() {
			// TODO: the part is repetition
			//  with APPs Installation Location requirement document
			// 获取merge信息
			let mergeStorageList
			try {
				mergeStorageList = await this.$api.local_storage
					.getMergerfsInfo()
					.then(res => res.data.data[0].source_volume_uuids)
			} catch (e) {
				mergeStorageList = []
				console.log(e)
			}
			this.$buefy.modal.open({
				component: MergeStorages,
				hasModalCard: true,
				canCancel: false,
				animation: 'files-dialog',
				props: {
					mergeStorageList,
				},
				events: {},
			})
		},

		clampSidebarWidth(width) {
			const pixels = Number.isFinite(width) ? Math.round(width) : sidebarDefaultWidth
			return Math.max(sidebarMinWidth, Math.min(this.sidebarMaxWidth, pixels))
		},
		startSidebarResize(event) {
			if (event.button !== 0 || this.sidebarDrag)
				return
			event.preventDefault()
			event.currentTarget.setPointerCapture(event.pointerId)
			this.sidebarDrag = {
				id: event.pointerId,
				startX: event.clientX,
				startWidth: this.sidebarWidth,
				width: this.sidebarWidth,
			}
		},
		moveSidebarResize(event) {
			const drag = this.sidebarDrag
			if (drag?.id === event.pointerId)
				drag.width = drag.startWidth + event.clientX - drag.startX
		},
		finishSidebarResize(event) {
			if (this.sidebarDrag?.id !== event.pointerId)
				return
			this.moveSidebarResize(event)
			if (this.sidebarWidth !== this.sidebarDrag.startWidth)
				this.savedSidebarWidth = this.sidebarWidth
			this.sidebarDrag = null
		},
		cancelSidebarResize(event) {
			if (this.sidebarDrag?.id === event.pointerId)
				this.sidebarDrag = null
		},
		resizeSidebarWithKeyboard(event) {
			const widths = {
				ArrowLeft: this.sidebarWidth - sidebarKeyboardStep,
				ArrowRight: this.sidebarWidth + sidebarKeyboardStep,
				Home: sidebarMinWidth,
				End: this.sidebarMaxWidth,
			}
			if (!Object.hasOwn(widths, event.key))
				return
			event.preventDefault()
			const width = this.clampSidebarWidth(widths[event.key])
			if (width !== this.sidebarWidth)
				this.savedSidebarWidth = width
		},
		handleShowSideBar() {
			this.isSideBarOpen = true
		},
		handleHideSideBar() {
			this.isSideBarOpen = false
		},

		hideMobileSidebar() {
			if (this.isMobile) {
				this.$refs.sidebar.close()
			}
		},
	},
	sockets: {
		'casaos:file:operate': function (res) {
			let tasks
			try {
				tasks = JSON.parse(res?.Properties?.file_operate)?.data
			} catch {
				return
			}
			if (Array.isArray(tasks) && tasks.some(task => task?.finished && task.to === this.currentPath))
				this.reload()
		},
		'casaos:system:utilization': function () {
			// USB
			// this.usbDisks = data.body.sys_usb
		},
		storage_status() {
			// Storage
			this.reload()
		},
		'local-storage:disk:added': function () {
			clearTimeout(this.diskReloadTimer)
			this.diskReloadTimer = setTimeout(() => {
				if (!this.isUnmounted && this.currentPath === this.rootPath) {
					this.reload()
				}
			}, 500)
		},
	},
}
</script>

<style lang="scss" scoped>
@font-face {
	font-family: "Material Icons Outlined";
	font-style: normal;
	font-weight: 400;
	font-display: block;
	src: url("../../assets/fonts/material-icons-outlined-files.woff2") format("woff2");
}

.file-view-icon {
	display: inline-block;
	width: 1em;
	height: 1em;
	font: 400 24px/1 "Material Icons Outlined";
	font-feature-settings: "liga";
	letter-spacing: normal;
	white-space: nowrap;
	vertical-align: middle;
	direction: ltr;

	@media (prefers-reduced-motion: no-preference) {
		transition: scale var(--casa-feedback-duration) var(--casa-transition-easing);

		[role="button"]:active > & {
			scale: 0.92;
		}
	}
}

.files-compact-icons {
	.cover,
	.file-view-icon {
		transform: scale(0.833333);
	}
}

.files-add-smb {
	display: grid;
	width: 2.5rem;
	height: 2.5rem;
	place-items: center;
	padding: 0;
	border: 0;
	border-radius: 0.5rem;
	background: transparent;
	color: inherit;
	cursor: pointer;
	transition: background-color var(--casa-feedback-duration) ease-out;
}

.files-add-smb:hover,
.files-add-smb:focus-visible {
	background: var(--casa-border-subtle);
}

.files-sidebar-resizable {
	--files-sidebar-resize-gutter: 12px;

	position: relative;
	padding-right: var(--files-sidebar-resize-gutter);
}

.files-sidebar-resize-edge {
	position: absolute;
	inset: 0 0 0 auto;
	width: var(--files-sidebar-resize-gutter);
	border-right: 2px solid transparent;
	outline: none;
	cursor: col-resize;
	touch-action: none;
	user-select: none;

	&:hover,
	&:focus-visible,
	.files-sidebar-resizing & {
		border-right-color: $primary;

		@media (forced-colors: active) {
			forced-color-adjust: none;
			border-right-color: Highlight;
		}
	}
}

.files-sidebar-button {
	width: 100%;
	background: transparent;
	border: 0;
	font: inherit;
}

.folder-loading {
	visibility: hidden;
	animation: show-folder-loading var(--casa-feedback-duration) ease-out 200ms forwards;
}

@keyframes show-folder-loading {
	from {
		visibility: visible;
		opacity: 0;
	}

	to {
		visibility: visible;
		opacity: 1;
	}
}

.icon-size-footer {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	justify-content: flex-end;
	min-height: 2.5rem;
	padding: 0 1.5rem;
	border-top: 1px solid var(--casa-border-subtle);
}

.icon-size-slider {
	width: min(100%, 4rem);
	height: 2rem;
	margin: 0;
	cursor: pointer;

	@media (forced-colors: none) {
		appearance: none;
		background: transparent;

		&::-webkit-slider-runnable-track {
			height: 4px;
			border-radius: 2px;
			background: var(--casa-border-strong);
		}

		&::-moz-range-track {
			height: 4px;
			border-radius: 2px;
			background: var(--casa-border-strong);
		}

		&::-webkit-slider-thumb {
			appearance: none;
			width: 12px;
			height: 12px;
			margin-top: -4px;
			border: 0;
			border-radius: 50%;
			background: #949494;
		}

		&::-moz-range-thumb {
			width: 12px;
			height: 12px;
			border: 0;
			border-radius: 50%;
			background: #949494;
		}
	}
}

.full-screen {
	position: absolute;
	width: 100%;
	height: 100%;
	background-color: var(--casa-surface);
	z-index: 20;
	display: flex;

	// on a tab of its own (#/files) the panel is the whole window
	.modal-card {
		width: 100% !important;
		height: 100% !important;
		max-height: 100% !important;
		border-radius: 0;
		overflow: hidden;
	}
}

:deep(.file-move-target) {
	outline: 2px solid var(--bulma-link, #3285ff);
	outline-offset: -2px;
	border-radius: 4px;
}
</style>
