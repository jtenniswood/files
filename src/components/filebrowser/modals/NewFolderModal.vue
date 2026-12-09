<template>
	<div class="modal-card">
		<!-- Modal-Card Header Start -->
		<header class="modal-card-head">
			<div class="is-flex-grow-1">
				<h3 class="title is-header">{{ $t('New Folder') }}</h3>
			</div>
			<b-icon class="close-button" icon="close-outline" pack="casa" @click="$emit('close');" />
		</header>
		<!-- Modal-Card Header End -->
		<!-- Modal-Card Body Start -->
		<section class="modal-card-body ">
			<div class="node-card">
				<div class="cover is-flex is-justify-content-center is-align-items-center">
					<div class="folder-cover">
						<img :src="require('@/assets/img/filebrowser/folder-default.svg')" alt="folder"
							class="folder-icon">
					</div>
				</div>
				<b-field :message="errors" :type="errors ? 'is-danger' : 'is-success'" class="mb-3 mt-5 has-text-light" expanded>
					<b-input v-model="fileName" :disabled="isSubmitting" @keyup.enter="submitName" ref="nameInput"
						@update:model-value="fileName = fileName.replace(/\//g, '')"></b-input>
				</b-field>
				<div v-if="!$standaloneFiles || isRootorDATA" class="notification pl-4 pri-height">
					<b-field>
						<b-checkbox v-show="isRootorDATA" v-model="shortcut" type="is-info">
							{{ $t('Add to Pinned') }}
						</b-checkbox>
					</b-field>
					<b-field v-if="!$standaloneFiles">
						<b-checkbox v-model="shared" type="is-info">
							{{ $t('Shared') }}
						</b-checkbox>
					</b-field>
					<!-- Ticking Shared used to put the folder on the network readable and
						writable by anyone, with nothing on screen saying so. -->
					<template v-if="shared">
						<b-field>
							<b-checkbox v-model="requireAccount" type="is-info">
								{{ $t('Require an account') }}
							</b-checkbox>
						</b-field>
						<b-field v-if="requireAccount" class="mb-2">
							<b-select v-model="username" :placeholder="$t('Choose an account')" expanded size="is-small">
								<option v-for="user in users" :key="user" :value="user">{{ user }}</option>
							</b-select>
						</b-field>
						<p class="has-text-full-03 is-size-7">
							<a v-if="requireAccount" href="#" @click.prevent="manageUsers">{{ $t('Manage accounts') }}</a>
							<template v-else>{{ $t('Anyone on the network can read and write this folder.') }}</template>
						</p>
					</template>
				</div>

			</div>

		</section>
		<!-- Modal-Card Body End -->
		<!-- Modal-Card Footer Start -->
		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<div>
				<b-button :disabled="!canSubmitName" :loading="isSubmitting" :label="$t('Submit')"
					expaned rounded type="is-primary" @click="submitName" />
			</div>
		</footer>
		<!-- Modal-Card Footer End -->
	</div>
</template>

<script>
import path from 'path'
import { nameForm } from './nameForm'
import { pinItem, requireSuccess } from '../fileOperations'
import { mixin } from '@/mixins/mixin'
import SambaUsersModal from '@/components/filebrowser/shared/SambaUsersModal.vue'

export default {
	mixins: [mixin, nameForm],
	props: {
		currentPath: String,
		rootPath: {
			type: String,
			default: '/DATA',
		},
	},
	data() {
		return {
			fileName: 'New Folder',
			shortcut: false,
			shared: false,
			requireAccount: false,
			username: '',
			users: [],
		}
	},
	computed: {
		missingShareAccount() {
			return this.shared && this.requireAccount && !this.username
		},
		isRootorDATA() {
			return this.currentPath === '/' || this.currentPath === this.rootPath
		},
	},
	mounted() {
		if (!this.$standaloneFiles)
			this.loadUsers()
		this.shortcut = this.isRootorDATA
	},
	methods: {

		async loadUsers() {
			try {
				const response = await this.$api.samba.getUsers()
				this.users = response.data.data || []
			} catch {
				this.users = []
			}
		},

		manageUsers() {
			this.$buefy.modal.open({
				component: SambaUsersModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
				events: { close: () => this.loadUsers() },
			})
		},

		nameRequest(name) {
			const newPath = path.join(this.currentPath, name)
			const { shortcut, shared, requireAccount, username } = this
			return {
				request: this.$api.folder.create(newPath),
				afterCreate: async () => {
					if (shortcut)
						await pinItem(this, { name, path: newPath, is_dir: true }, true)
					if (shared) {
						requireSuccess(await this.$api.samba.createShare([{
							path: newPath,
							anonymous: !requireAccount,
							username: requireAccount ? username : '',
							time_machine: false,
						}]))
					}
				},
			}
		},
	},
}
</script>

<style lang="scss">
//$background: hsl(0, 0%, 97%);
//$notification-background-color: $background;
.pri-height {
	height: 5.625rem;
}
</style>
