<template>
	<form class="modal-card mx-auto" @submit.prevent="connect">
		<header class="modal-card-head is-shadowless py-4">
			<h3 class="title is-header">{{ $t('Add SMB share') }}</h3>
		</header>
		<section class="modal-card-body">
			<b-field :label="$t('Drive name')" label-for="smb-drive-name">
				<b-input id="smb-drive-name" v-model.trim="name" :compat-fallthrough="false" :disabled="pending"
					:has-counter="false" maxlength="64" required />
			</b-field>
			<b-field :label="$t('SMB share address')" label-for="smb-drive-address">
				<b-input id="smb-drive-address" v-model.trim="address" :compat-fallthrough="false" :disabled="pending"
					:has-counter="false" maxlength="512" placeholder="smb://nas.local/Media" required />
			</b-field>
			<div class="credentials">
				<b-field class="mb-0" :label="$t('Username')" label-for="smb-drive-username">
					<b-input id="smb-drive-username" v-model="username" :compat-fallthrough="false" :disabled="pending"
						:has-counter="false" aria-describedby="smb-guest-hint" autocomplete="username" maxlength="128" />
				</b-field>
				<b-field class="mb-0" :label="$t('Password')" label-for="smb-drive-password">
					<b-input id="smb-drive-password" v-model="password" :compat-fallthrough="false" :disabled="pending"
						:has-counter="false" aria-describedby="smb-guest-hint" autocomplete="off" maxlength="512" type="password" />
				</b-field>
			</div>
			<p id="smb-guest-hint" class="settings-intro mt-2">{{ $t('Leave the credentials blank for a guest share.') }}</p>
			<p v-if="error" class="help is-danger" role="alert">{{ error }}</p>
		</section>
		<footer class="modal-card-foot is-justify-content-flex-end py-4">
			<b-button :disabled="pending" rounded @click="$emit('close')">{{ $t('Close') }}</b-button>
			<b-button :disabled="pending || !name || !address" :loading="pending" native-type="submit"
				rounded type="is-primary">
				{{ $t('Connect') }}
			</b-button>
		</footer>
	</form>
</template>

<script>
export default {
	emits: ['change', 'close', 'open'],
	data() {
		return {
			name: '',
			address: '',
			username: '',
			password: '',
			error: '',
			pending: false,
		}
	},
	methods: {
		async connect() {
			if (this.pending)
				return
			this.pending = true
			this.error = ''
			const { name, address, username, password } = this
			try {
				const response = await this.$api.file.connectSmbDrive({
					name,
					address,
					username,
					password,
				})
				const drives = response.data.data
				this.password = ''
				this.$emit('change', drives)
				const drive = drives.find(drive => drive.name === name)
				if (drive) {
					this.$emit('open', drive.path)
					this.$emit('close')
				}
			} catch (error) {
				this.error = error.response?.data?.message || this.$t('Could not update SMB drives.')
			} finally {
				this.pending = false
			}
		},
	},
}
</script>

<style scoped>
.credentials {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
	gap: 0.75rem;
}
</style>
