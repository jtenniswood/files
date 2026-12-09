<template>
	<div class="modal-card">
		<!-- Modal-Card Header Start -->
		<header class="modal-card-head">
			<div class="is-flex-grow-1">
				<h3 class="title is-header">{{ $t('New File') }}</h3>
			</div>
			<b-icon class="close-button" icon="close-outline" pack="casa" @click="$emit('close');" />
		</header>
		<!-- Modal-Card Header End -->
		<!-- Modal-Card Body Start -->
		<section class="modal-card-body ">
			<div class="node-card">
				<div class="cover is-flex is-justify-content-center is-align-items-center">
					<div class="folder-cover">
						<img :src="require('@/assets/img/filebrowser/text-x-generic.svg')" alt="folder"
							class="folder-icon">
					</div>
				</div>
				<b-field :message="errors" :type="errors ? 'is-danger' : 'is-success'" class="mb-0 mt-5 has-text-light" expanded>
					<b-input v-model="fileName" :disabled="isSubmitting" @keyup.enter="submitName" ref="nameInput"
						@update:model-value="fileName = fileName.replace(/\//g, '')"></b-input>
				</b-field>
			</div>

		</section>
		<!-- Modal-Card Body End -->
		<!-- Modal-Card Footer Start -->
		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<div>
				<b-button :disabled="!canSubmitName" :loading="isSubmitting" :label="$t('Submit')" expaned rounded type="is-primary" @click="submitName" />
			</div>
		</footer>
		<!-- Modal-Card Footer End -->
	</div>
</template>

<script>
import path from 'path'
import { nameForm } from './nameForm'
import { mixin } from '@/mixins/mixin'

export default {
	mixins: [mixin, nameForm],
	props: {
		currentPath: String,
	},
	data() {
		return {
			fileName: 'New File',
		}
	},
	methods: {
		nameRequest(name) {
			return { request: this.$api.file.create(path.join(this.currentPath, name)) }
		},
	},
}
</script>

<style></style>
