<template>
	<form class="modal-card" @submit.prevent="connect">
		<header class="modal-card-head">
			<h3 class="title is-header">{{ $t('SMB drives') }}</h3>
		</header>
		<section class="modal-card-body">
			<ul v-if="drives.length" class="smb-drive-list mb-5">
				<li v-for="drive in drives" :key="drive.path" class="smb-drive-row">
					<b-button :disabled="!!pending" class="smb-drive-link" type="is-text" @click="open(drive.path)">
						{{ drive.name }}
					</b-button>
					<b-button :disabled="!!pending" :loading="pending === drive.path" size="is-small"
						@click="disconnect(drive)">
						{{ $t('Disconnect') }}
					</b-button>
				</li>
			</ul>
			<b-field :label="$t('Drive name')" label-for="smb-drive-name">
				<b-input id="smb-drive-name" v-model.trim="name" :disabled="!!pending" maxlength="64" required />
			</b-field>
			<b-field :label="$t('SMB share address')" label-for="smb-drive-address">
				<b-input id="smb-drive-address" v-model.trim="address" :disabled="!!pending" maxlength="512"
					placeholder="smb://nas.local/Media" required />
			</b-field>
			<b-field :label="$t('Username')" label-for="smb-drive-username">
				<b-input id="smb-drive-username" v-model="username" :disabled="!!pending" autocomplete="username" maxlength="128" />
			</b-field>
			<b-field :label="$t('Password')" label-for="smb-drive-password">
				<b-input id="smb-drive-password" v-model="password" :disabled="!!pending" autocomplete="off" maxlength="512"
					type="password" />
			</b-field>
			<b-field :label="$t('Domain (optional)')" label-for="smb-drive-domain">
				<b-input id="smb-drive-domain" v-model="domain" :disabled="!!pending" maxlength="128" />
			</b-field>
			<p class="is-size-7">{{ $t('Leave the credentials blank for a guest share.') }}</p>
			<p v-if="error" class="help is-danger" role="alert">{{ error }}</p>
		</section>
		<footer class="modal-card-foot is-justify-content-flex-end">
			<b-button :disabled="!!pending" rounded @click="$emit('close')">{{ $t('Close') }}</b-button>
			<b-button :disabled="!!pending || !name || !address" :loading="pending === 'mount'" native-type="submit"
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
			domain: '',
			error: '',
			pending: '',
		}
	},
	methods: {
		open(path) {
			this.$emit('open', path)
			this.$emit('close')
		},
		async change(pending, request) {
			if (this.pending)
				return false
			this.pending = pending
			this.error = ''
			try {
				const response = await request()
				this.drives = response.data.data
				this.$emit('change', this.drives)
				return true
			} catch (error) {
				this.error = error.response?.data?.message || this.$t('Could not update SMB drives.')
				return false
			} finally {
				this.pending = ''
			}
		},
		async connect() {
			const { name, address, username, password, domain } = this
			if (await this.change('mount', () => this.$api.file.connectSmbDrive({
				name,
				address,
				username,
				password,
				domain,
			}))) {
				this.password = ''
				const drive = this.drives.find(drive => drive.name === name)
				if (drive)
					this.open(drive.path)
			}
		},
		disconnect(drive) {
			return this.change(drive.path, () => this.$api.file.disconnectSmbDrive(drive.name))
		},
	},
}
</script>

<style scoped>
.smb-drive-list {
	list-style: none;
}

.smb-drive-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 1rem;
}

.smb-drive-link {
	min-width: 0;
	white-space: normal;
	overflow-wrap: anywhere;
	text-align: left;
}
</style>
