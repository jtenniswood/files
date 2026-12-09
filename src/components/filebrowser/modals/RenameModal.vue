<template>
	<div class="modal-card">
		<!-- Modal-Card Header Start -->
		<header class="modal-card-head">
			<div class="is-flex-grow-1">
				<h3 class="title is-header">{{ $t('Rename') }}</h3>
			</div>
			<b-icon class="close-button" icon="close-outline" pack="casa" @click="$emit('close');" />
		</header>
		<!-- Modal-Card Header End -->
		<!-- Modal-Card Body Start -->
		<section class="modal-card-body ">
			<div class="node-card">
				<div class="cover is-flex is-justify-content-center is-align-items-center">
					<div :class="coverType(item)">
						<img :class="iconType(item)" :src="getIconFile(item)" alt="folder">
					</div>
				</div>
				<file-name-input v-model="fileName" :disabled="isSubmitting" :errors="errors" class="mb-3" @submit="submitName" />
			</div>

		</section>
		<!-- Modal-Card Body End -->
		<!-- Modal-Card Footer Start -->
		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<div>
				<b-button :disabled="!canSubmitName" :loading="isSubmitting" :label="$t('Submit')" rounded type="is-primary" @click="submitName" />
			</div>
		</footer>
		<!-- Modal-Card Footer End -->
	</div>
</template>

<script>
import path from 'path'
import { mixin } from '@/mixins/mixin'
import FileNameInput from './FileNameInput.vue'
import { nameForm } from './nameForm'

export default {
	components: { FileNameInput },
	mixins: [mixin, nameForm],
	props: {
		item: Object,
	},
	data() {
		return {
			fileName: this.item.name,
		}
	},
	methods: {
		nameRequest(name) {
			return {
				request: this.$api.file.rename(this.item.path, path.join(path.dirname(this.item.path), name)),
			}
		},
	},
}
</script>

<style></style>
