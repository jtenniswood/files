<template>
	<form class="modal-card" @submit.prevent="connect">
		<header class="modal-card-head">
			<h3 class="title is-header">{{ $t('SMB drives') }}</h3>
		</header>
		<section class="modal-card-body">
			<ul v-if="drives.length" class="smb-drive-list mb-5">
				<li v-for="drive in drives" :key="drive.path">
					<b-button :disabled="pending" class="smb-drive-link" type="is-text" @click="open(drive.path)">
						{{ drive.name }}
					</b-button>
				</li>
			</ul>
			<b-field :label="$t('Drive name')" label-for="smb-drive-name">
				<b-input id="smb-drive-name" v-model.trim="name" :disabled="pending" maxlength="64" required />
			</b-field>
			<b-field :label="$t('SMB share address')" label-for="smb-drive-address">
				<b-input id="smb-drive-address" v-model.trim="address" :disabled="pending" maxlength="512"
					placeholder="smb://nas.local/Media" required />
			</b-field>
			<b-field :label="$t('Username')" label-for="smb-drive-username">
				<b-input id="smb-drive-username" v-model="username" :disabled="pending" autocomplete="username" maxlength="128" />
			</b-field>
			<b-field :label="$t('Password')" label-for="smb-drive-password">
				<b-input id="smb-drive-password" v-model="password" :disabled="pending" autocomplete="off" maxlength="512"
					type="password" />
			</b-field>
			<p class="is-size-7">{{ $t('Leave the credentials blank for a guest share.') }}</p>
			<p v-if="error" class="help is-danger" role="alert">{{ error }}</p>
		</section>
		<footer class="modal-card-foot is-justify-content-flex-end">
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
	props: {
		initialDrives: { type: Array, required: true },
	},
	emits: ['change', 'close', 'open'],
	data() {
		return {
			drives: this.initialDrives,
			name: '',
			address: '',
			username: '',
			password: '',
			error: '',
			pending: false,
		}
	},
	methods: {
		open(path) {
			this.$emit('open', path)
			this.$emit('close')
		},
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
				this.drives = response.data.data
				this.password = ''
				this.$emit('change', this.drives)
				const drive = this.drives.find(drive => drive.name === name)
				if (drive)
					this.open(drive.path)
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
.smb-drive-list {
	list-style: none;
}

.smb-drive-link {
	min-width: 0;
	white-space: normal;
	overflow-wrap: anywhere;
	text-align: left;
}
</style>
