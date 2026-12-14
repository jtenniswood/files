<template>
	<div class="overlay">
		<header class="modal-card-head">
			<div class="is-flex-grow-1 is-flex ">
				<!-- Title Start -->
				<h3 class="title is-5 one-line mr-4">{{ isPreviewingHtml ? item.name : $t('Code Editor') }}</h3>
				<!-- Title End -->
			</div>
			<div class="is-flex is-align-items-center">
				<b-button v-if="isHtml && (!$standaloneFiles || startInSource)" :disabled="!hasFileContent"
					:label="$t(htmlModeLabel)"
					class="mr-2" rounded size="is-small" @click="toggleHtmlPreview" />
				<!-- Save File Button Start -->
				<b-button v-if="!isPreviewingHtml" :disabled="!hasFileContent || isSaving" :loading="isSaving"
					:label="$t('Save')" class="mr-3" icon-left="content-save" rounded size="is-small" type="is-dark"
					@click="saveFile(false)" />
				<!-- Save File Button Start -->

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

		<!-- Editor Breadcrumb Start -->
		<div class="file-path-bread">
			<b-breadcrumb size="is-small">
				<b-breadcrumb-item v-for="(item, index) in pathArray" :key="`f-${index}`" active>{{ item }}
				</b-breadcrumb-item>
			</b-breadcrumb>
		</div>
		<!-- Editor Breadcrumb End -->

		<div v-if="isPreviewingHtml" class="v-container html-preview">
			<p v-if="fileReadFailed" class="html-preview-status" role="alert">{{ $t('The preview could not be loaded.') }}</p>
			<p v-else-if="!hasFileContent" class="html-preview-status" role="status">{{ $t('Loading...') }}</p>
			<html-preview v-else :code="code" :title="item.name" />
		</div>
		<!-- Editor Start -->
		<div v-show="!isPreviewingHtml" class="is-flex is-justify-content-center is-align-items-center is-flex-grow-1 v-container pb-5">
			<codemirror ref="cmEditor" :value="code" :filename="item.name" :read-only="!hasFileContent"
				:extensions="lintExtensions" @input="onCmCodeChange" @save="saveFile()" />
		</div>
		<!-- Editor End -->
	</div>
</template>

<script>
import { markRaw } from 'vue'
import { fileLint } from './fileLint'
import escape from 'lodash/escape'
import HtmlPreview from './HtmlPreview.vue'
import codemirror from '@/components/basicComponents/CodeMirror.vue'
import { mixin } from '@/mixins/mixin'

export default {
	components: {
		Codemirror: codemirror,
		HtmlPreview,
	},
	mixins: [mixin],
	props: {
		startInSource: Boolean,
		item: {
			type: Object,
			default: () => {
				return {
					path: '',
					name: '',
				}
			},
		},
	},
	data() {
		return {
			code: '',
			hasFileContent: false,
			isSaving: false,
			lineSeparator: '\n',
			fileReadFailed: false,
			fileVersion: null,
			showSource: this.startInSource,
			isChange: false,
		}
	},

	computed: {
		isHtml() {
			return this.hasHtmlPreview(this.item)
		},
		htmlModeLabel() {
			if (!this.isPreviewingHtml)
				return 'Preview'
			return this.startInSource ? 'Back to source' : 'Edit'
		},
		isPreviewingHtml() {
			return this.isHtml && !this.showSource
		},
		lintExtensions() {
			return markRaw(fileLint(this.item.name))
		},
		pathArray() {
			return this.item.path.substr(1).split('/')
		},
	},
	mounted() {
		this.readFile()
	},

	methods: {
		toggleHtmlPreview() {
			this.showSource = !this.showSource
			if (this.showSource)
				this.$nextTick(() => this.$refs.cmEditor?.refresh())
		},
		// The editor wrapper takes `value` and emits `input`: a v-model here would pass `modelValue`,
		// which it ignores, and every file would open empty.
		onCmCodeChange(text) {
			this.code = text
			this.isChange = true
		},
		readFile() {
			this.$api.file.download(this.item.path).then((res) => {
				if (!this.$refs.cmEditor)
					return
				this.fileVersion = res.headers?.['x-files-version']
				const source = res.data
				this.lineSeparator = source.includes('\r\n')
					? '\r\n'
					: '\n'
				this.code = source.replace(/\r\n?/g, '\n')
				this.isChange = false
				this.hasFileContent = true
			}).catch((error) => {
				this.fileReadFailed = true
				if (!this.isPreviewingHtml)
					this.showFileError(error)
			})
		},
		showFileError(error) {
			this.$buefy.toast.open({
				message: escape(error.response?.data?.message || error.message),
				type: 'is-danger',
			})
		},
		async saveFile(leave = false) {
			if (!this.hasFileContent || this.isSaving)
				return
			const snapshot = this.code
			this.isSaving = true
			try {
				const content = snapshot.replaceAll('\n', this.lineSeparator)
				const { data, headers } = this.fileVersion
					? await this.$api.file.update(this.item.path, content, this.fileVersion)
					: await this.$api.file.update(this.item.path, content)
				if (Number(data.success) !== 200) {
					this.$buefy.toast.open({
						message: escape(data.message),
						type: 'is-danger',
					})
					return
				}
				this.fileVersion = headers?.['x-files-version']
				// Edits made while the request was in flight still need a save.
				this.isChange = this.code !== snapshot
				if (this.isChange)
					return
				this.$buefy.toast.open({
					message: this.$t('Saved'),
					type: 'is-success',
				})
				if (leave)
					this.$emit('close')
			} catch (error) {
				this.showFileError(error)
			} finally {
				this.isSaving = false
			}
		},
		download() {
			this.downloadFile(this.item)
		},
		close() {
			if (this.isSaving)
				return
			if (this.isChange) {
				this.$buefy.dialog.confirm({
					title: this.$t('Want to save?'),
					message: this.$t('Your changes will be lost if you don’t save them.'),

					hasIcon: true,
					canCancel: ['button'],
					confirmText: this.$t('Save'),
					cancelText: this.$t('Don’t Save'),
					onConfirm: () => {
						this.saveFile(true)
					},
					onCancel: () => {
						this.$emit('close')
					},
				})
			} else {
				this.$emit('close')
			}
		},
	},

}
</script>

<style scoped>
.html-preview {
	background-color: var(--casa-surface);
}

.html-preview-status {
	display: grid;
	height: 100%;
	place-items: center;
	padding: 1rem;
	text-align: center;
}
</style>
