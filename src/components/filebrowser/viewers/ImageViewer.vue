<template>
	<div id="image_viewer" class="overlay" @mousemove="onMouseMove" @touchmove="onMouseMove">
		<header class="modal-card-head">
			<div class="is-flex  is-flex-grow-1 is-flex-shrink-1">
				<!-- Title Start -->
				<h3 class="title is-5 one-line mr-4">{{ currentItem.name }}</h3>
				<!-- Title End -->
			</div>
			<div class="is-flex is-align-items-center is-flex-shrink-0">
				<!-- Download File Button Start -->
				<b-button :label="$t('Download')" class="mr-2" icon-left="download" rounded size="is-small"
					type="is-primary" @click="download" />
				<!-- Download File Button End -->

				<!-- Close Button Start -->
				<div class="close-button" @click="close">
					<b-icon icon="close-outline" pack="casa"></b-icon>
				</div>
				<!-- Close File Button End -->
			</div>
		</header>

		<!-- Toolbar Start -->
		<div :class="{ 'is-idle': !isMoving }" class="img-toolbar is-flex">
			<b-tooltip :label="$t('Previous')" type="is-dark">
				<button :aria-label="$t('Previous')" :disabled="disablePrev" class="toolbar-item" type="button" @click="prev">
					<b-icon aria-hidden="true" icon="arrow-left-thin" size="is-medium" />
				</button>
			</b-tooltip>
			<b-tooltip :label="$t('Zoom in')" type="is-dark">
				<button :aria-label="$t('Zoom in')" class="toolbar-item" type="button" @click="$refs.viewer.zoom(0.1)">
					<b-icon aria-hidden="true" icon="magnify-plus-outline" size="is-medium" />
				</button>
			</b-tooltip>
			<b-tooltip :label="$t('Rotate')" type="is-dark">
				<button :aria-label="$t('Rotate')" class="toolbar-item" type="button" @click="$refs.viewer.rotate(90)">
					<b-icon aria-hidden="true" custom-class="mdi-flip-h" icon="format-rotate-90" size="is-medium" />
				</button>
			</b-tooltip>
			<b-tooltip :label="$t('Reset')" type="is-dark">
				<button :aria-label="$t('Reset')" class="toolbar-item" type="button" @click="$refs.viewer.reset()">
					<b-icon aria-hidden="true" icon="restore" size="is-medium" />
				</button>
			</b-tooltip>
			<b-tooltip :label="$t('Zoom out')" type="is-dark">
				<button :aria-label="$t('Zoom out')" class="toolbar-item" type="button" @click="$refs.viewer.zoom(-0.1)">
					<b-icon aria-hidden="true" icon="magnify-minus-outline" size="is-medium" />
				</button>
			</b-tooltip>
			<b-tooltip v-if="filePanel?.canChangeHere" :label="$t('Delete')" type="is-dark">
				<button :aria-label="$t('Delete')" :disabled="isDeleting" class="toolbar-item" type="button" @click="remove">
					<b-icon aria-hidden="true" icon="delete-outline" size="is-medium" />
				</button>
			</b-tooltip>
			<b-tooltip :label="$t('INext')" type="is-dark">
				<button :aria-label="$t('INext')" :disabled="disableNext" class="toolbar-item" type="button" @click="next">
					<b-icon aria-hidden="true" icon="arrow-right-thin" size="is-medium" />
				</button>
			</b-tooltip>
		</div>
		<!-- Toolbar End -->

		<!-- Player Start -->
		<div class=" v-container pl-4 pr-4">
			<viewer ref="viewer" v-bind="viewerOptions" class="viewer">
				<img alt="image" v-for="src in currentItemArray" :key="src" :src="src">
			</viewer>
		</div>
		<!-- Player Start -->

	</div>
</template>

<script>
import { Viewer } from 'v-viewer'
import { mixin } from '@/mixins/mixin'

export default {
	mixins: [mixin],
	inject: {
		filePanel: { default: null },
	},
	props: {
		item: {
			type: Object,
			default: () => {
				return {
					path: '',
					name: '',
				}
			},
		},

		list: [],
	},
	components: {
		Viewer,
	},
	data() {
		return {
			isMoving: false,
			isDeleting: false,
			timeout: null,
			itemList: [],
			currentItem: this.item,
			currentItemIndex: 0,
			currentItemArray: [],
			viewerOptions: {
				button: false, // Hide FullScreen Button
				toolbar: false, // Hide Toolbar
				title: false, // Hide Title
				navbar: false, // Hide Navbar
				backdrop: false, // Hide Background
				transition: false, // Without css3 animation
				inline: true,
				initialViewIndex: 0,
			},
		}
	},
	computed: {
		disableNext() {
			return this.currentItemIndex == this.itemList.length - 1
		},
		disablePrev() {
			return this.currentItemIndex == 0
		},
	},
	created() {
		this.filterImages()
		this.getCurrentImageIndex()
		this.setSourceImageURLs()
	},
	mounted() {
		this.onMouseMove()
		window.addEventListener('keyup', this.handleKeyUp)
	},
	beforeUnmount() {
		clearTimeout(this.timeout)
		window.removeEventListener('keyup', this.handleKeyUp)
	},

	methods: {
		handleKeyUp(event) {
			if (event.target?.closest?.('.dialog'))
				return
			if (event.code === 'ArrowRight')
				this.next()
			else if (event.code === 'ArrowLeft')
				this.prev()
		},
		close() {
			this.$emit('close')
		},
		remove() {
			if (!this.filePanel?.canChangeHere || this.isDeleting)
				return
			this.filePanel.confirmDelete([this.currentItem], async (deletion) => {
				this.isDeleting = true
				try {
					if (await deletion)
						this.close()
				} finally {
					this.isDeleting = false
				}
			})
		},
		download() {
			this.$refs.dropDown?.toggle()
			this.downloadFile(this.currentItem)
		},
		next() {
			if (this.currentItemIndex < this.itemList.length - 1) {
				this.currentItemIndex++
				this.setSourceImageURLs()
			}
		},
		prev() {
			if (this.currentItemIndex > 0) {
				this.currentItemIndex--
				this.setSourceImageURLs()
			}
		},
		filterImages() {
			this.itemList = this.list.filter(item => !item.is_dir && this.getPanelType(item) === 'image-viewer')
		},
		getCurrentImageIndex() {
			this.itemList.forEach((item, index) => {
				if (item == this.currentItem) {
					this.currentItemIndex = index
				}
			})
		},
		setSourceImageURLs() {
			this.currentItem = this.itemList[this.currentItemIndex]
			this.currentItemArray = [this.getFileUrl(this.currentItem)]
		},
		// Hide Toolbar after 5 seconds
		onMouseMove() {
			this.isMoving = true
			if (this.timeout !== null) {
				clearTimeout(this.timeout)
			}
			this.timeout = setTimeout(() => {
				this.isMoving = false
				this.timeout = null
			}, 5000)
		},
	},
}
</script>

<style lang="scss" scoped>
.img-toolbar {
	padding: 0.25rem;
}

.img-toolbar.is-idle:not(:has(:focus-visible)) {
	opacity: 0;
	pointer-events: none;
}

.toolbar-item {
	display: grid;
	place-items: center;
	width: clamp(36px, 12vw, 48px);
	height: 48px;
	padding: 0;
	border: 0;
	border-radius: 5px;
	background: transparent;
	color: white;
	cursor: pointer;

	:deep(.icon) {
		width: 36px;
		height: 36px;
	}

	&:disabled {
		opacity: 0.55;
		cursor: default;
	}

	&:enabled:hover,
	&:focus-visible {
		background-color: rgb(86, 86, 90);
	}

	&:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: -2px;
	}
}

.v-container::v-deep .viewer-canvas {
	background-image: url("data:image/svg+xml;utf8,%3C?xml version='1.0' encoding='UTF-8'?%3E%3Csvg xmlns='http://www.w3.org/2000/svg' width='50' height='50' viewBox='0 0 16 16'%3E%3Cpath fill='%23ccc' d='M8 6.5A1.5 1.5 0 1 0 8 9.5A1.5 1.5 0 1 0 8 6.5z' fill-opacity='0.1' /%3E%3C/svg%3E");
	background-color: transparent;
	background-repeat: repeat;
}
</style>
