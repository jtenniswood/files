<template>
	<main class="files-account-page settings-page">
		<div class="files-settings files-content-enter">
			<header class="settings-header">
				<RouterLink class="settings-back" :to="{ name: 'files', query: $route.query }">
					<span class="mdi mdi-arrow-left" aria-hidden="true" />
					Back to files
				</RouterLink>
				<h1 class="title">Settings</h1>
			</header>
			<div class="settings-content">
				<p v-if="error" class="notification is-danger is-light" role="alert">{{ error }}</p>
				<p v-if="notice" class="notification is-success is-light" role="status">{{ notice }}</p>
				<section class="settings-section" aria-labelledby="preferences-title">
					<h2 id="preferences-title" class="section-title">Preferences</h2>
					<div class="settings-panel">
						<div class="appearance-row">
							<div class="preference-label">
								<div>
									<h3 id="appearance-title">{{ $t('Appearance') }}</h3>
									<p>Choose how Files looks on this device.</p>
								</div>
							</div>
							<div class="theme-options" role="radiogroup" aria-labelledby="appearance-title">
								<label v-for="option in themeOptions" :key="option.value" class="theme-option">
									<input v-model="theme" type="radio" name="files-theme" :value="option.value" @change="setThemePreference(option.value)">
									<span class="theme-card">
										<span class="theme-preview" :class="option.value" aria-hidden="true">
											<span class="preview-window">
												<i class="mdi mdi-folder" /><i class="mdi mdi-folder" /><i class="mdi mdi-folder" />
											</span>
										</span>
										<span class="theme-caption">
											{{ $t(option.label) }}
											<i class="selection-mark mdi mdi-check" aria-hidden="true" />
										</span>
									</span>
								</label>
							</div>
						</div>
						<div class="settings-row preference-row">
							<div class="preference-label">
								<span class="settings-icon mdi mdi-folder-outline" aria-hidden="true" />
								<span>
									<strong id="hidden-files-title">{{ $t('Show hidden files') }}</strong>
									<span class="preference-description">Include items whose names start with a dot.</span>
								</span>
							</div>
							<b-switch aria-labelledby="hidden-files-title" :model-value="store.state.showHiddenFiles"
								@update:model-value="store.commit('SET_SHOW_HIDDEN_FILES', $event)" />
						</div>
						<div v-if="store.state.hiddenDrives.length" class="preference-row">
							<h3 class="has-text-weight-semibold">Hidden drives</h3>
							<div v-for="path in store.state.hiddenDrives" :key="path" class="settings-row mt-2">
								<span class="drive-path">{{ path }}</span>
								<button class="button is-small" type="button" :aria-label="`Show ${path} in sidebar`"
									@click="store.commit('SET_DRIVE_HIDDEN', { path, hidden: false })">Show in sidebar</button>
							</div>
						</div>
					</div>
				</section>
				<section v-if="!user.oidc" class="settings-section" aria-labelledby="security-title">
					<h2 id="security-title" class="section-title">Security</h2>
					<div class="settings-panel security-panel">
						<details class="password-settings">
							<summary>Change password <span class="mdi mdi-chevron-down" aria-hidden="true" /></summary>
							<form @submit.prevent="changePassword">
								<input type="hidden" autocomplete="username" :value="user.username">
								<label class="label" for="files-current-password">Current password</label>
								<input id="files-current-password" v-model="currentPassword" class="input mb-3" type="password" autocomplete="current-password" required>
								<label class="label" for="files-new-password">New password</label>
								<input id="files-new-password" v-model="newPassword" class="input" type="password" autocomplete="new-password" minlength="12" required>
								<p class="help mb-4">Use at least 12 characters.</p>
								<button class="button is-primary" :disabled="busy" type="submit">Change password</button>
							</form>
						</details>
						<div class="factor-settings">
							<div class="settings-row factor-heading">
								<h3 class="title is-6 mb-0">Two-factor sign-in</h3>
								<span class="settings-pill" :class="{ 'is-enabled': user.totp_enabled }">{{ user.totp_enabled ? 'On' : 'Off' }}</span>
							</div>
							<TwoFactorPanel v-if="twoFactorOpen" class="files-reveal" @change="factorChanged" @done="twoFactorOpen = false" />
							<button v-if="!twoFactorOpen" class="button" type="button" @click="twoFactorOpen = true">
								{{ user.totp_enabled ? 'Manage two-factor sign-in' : 'Set up an authenticator app' }}
							</button>
							<button v-else class="button is-ghost mt-2" type="button" @click="twoFactorOpen = false">Close two-factor settings</button>
						</div>
					</div>
				</section>
			</div>
		</div>
	</main>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useStore } from 'vuex'
import TwoFactorPanel from '@/components/account/TwoFactorPanel.vue'
import { readThemePreference, setThemePreference } from '@/mixins/app/themePreference'
import { filesAccountRequest } from '@/service/filesAccounts'

const store = useStore()
const user = computed(() => store.state.user)
const theme = ref(readThemePreference(undefined, 'light'))
const themeOptions = [
	{ value: 'light', label: 'Light' },
	{ value: 'dark', label: 'Dark' },
	{ value: 'system', label: 'Auto' },
]
const currentPassword = ref('')
const newPassword = ref('')
const twoFactorOpen = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')

async function run(operation) {
	if (busy.value)
		return
	busy.value = true
	notice.value = ''
	error.value = ''
	try {
		await operation()
	} catch (cause) {
		error.value = cause.message
	} finally {
		busy.value = false
	}
}

function changePassword() {
	return run(async () => {
		await filesAccountRequest('password', { method: 'PUT', body: { currentPassword: currentPassword.value, password: newPassword.value } })
		currentPassword.value = ''
		newPassword.value = ''
		twoFactorOpen.value = false
		notice.value = 'Your password was changed.'
	})
}

function factorChanged(value) {
	store.commit('SET_TOTP_ENABLED', value)
}
</script>

<style scoped>
.settings-page {
	background: var(--casa-surface-soft);
}

.files-settings {
	--panel-padding: clamp(1rem, 3vw, 1.5rem);
	max-width: 44rem;
	margin-inline: auto;
	padding-bottom: 2rem;
}

.settings-back {
	display: inline-flex;
	align-items: center;
	gap: 0.5rem;
	color: var(--casa-text-secondary);
	font-size: 0.875rem;
}

.settings-back:hover {
	text-decoration: underline;
}

.settings-header .title {
	margin-block: 1rem 1.75rem;
	font-size: clamp(2rem, 5vw, 2.75rem);
	letter-spacing: -0.045em;
}

.settings-content {
	display: grid;
	gap: 1.5rem;
}

.settings-content .notification {
	margin: 0;
}

.section-title {
	margin-bottom: 0.625rem;
	color: var(--casa-text-secondary);
	font-size: 0.9375rem;
	font-weight: 600;
}

.settings-panel {
	border: 1px solid var(--bulma-border);
	border-radius: 1rem;
	background: var(--casa-surface);
	color: var(--casa-text-emphasis);
	box-shadow: 0 2px 5px rgb(0 0 0 / 4%);
	overflow-wrap: anywhere;
}

.appearance-row,
.preference-row,
.factor-settings,
.password-settings summary {
	padding: var(--panel-padding);
}

.preference-row,
.factor-settings {
	border-top: 1px solid var(--bulma-border);
}

.settings-row,
.preference-label,
.password-settings summary,
.theme-caption {
	display: flex;
	align-items: center;
	gap: 0.75rem;
}

.settings-row,
.password-settings summary,
.theme-caption {
	justify-content: space-between;
}

.preference-label h3,
.password-settings summary {
	font-weight: 600;
}

.preference-label p,
.preference-description {
	display: block;
	margin-top: 0.125rem;
	color: var(--casa-text-hint);
	font-size: 0.875rem;
}

.settings-icon {
	color: var(--casa-text-secondary);
	font-size: 1.375rem;
}

.theme-options {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: clamp(0.375rem, 2vw, 0.875rem);
	margin-top: 1rem;
}

.theme-option {
	position: relative;
	cursor: pointer;
}

.theme-option input {
	position: absolute;
	opacity: 0;
}

.theme-card {
	display: block;
	overflow: hidden;
	border: 1px solid var(--bulma-border);
	border-radius: 0.625rem;
	transition: border-color var(--casa-feedback-duration) ease-out;
}

.theme-option input:checked + .theme-card {
	border-color: var(--bulma-link);
	box-shadow: 0 0 0 1px var(--bulma-link);
}

.theme-option input:focus-visible + .theme-card {
	outline: 2px solid var(--bulma-link);
	outline-offset: 3px;
}

/* Each thumbnail shows the same Files window in its respective palette. */
.theme-preview {
	--desktop: #e9eff8;
	--window: #fff;
	--rail: #d8e1ef;
	display: grid;
	place-items: end center;
	height: clamp(3.5rem, 9vw, 5.5rem);
	overflow: hidden;
	background: var(--desktop);
}

.theme-preview.dark {
	--desktop: #263247;
	--window: #364359;
	--rail: #465671;
}

.theme-preview.system {
	--desktop: linear-gradient(90deg, #e9eff8 50%, #263247 50%);
	--window: linear-gradient(90deg, white 50%, #364359 50%);
}

.preview-window {
	display: flex;
	align-items: center;
	justify-content: space-evenly;
	width: 78%;
	height: 73%;
	border-inline-start: clamp(0.375rem, 2vw, 1.375rem) solid var(--rail);
	border-top: 0.375rem solid var(--rail);
	border-radius: 0.3rem 0.3rem 0 0;
	background: var(--window);
	box-shadow: 0 0.25rem 0.75rem rgb(22 37 65 / 12%);
	color: #729bd9;
	font-size: clamp(0.65rem, 2.5vw, 1.375rem);
}

.theme-caption {
	padding: 0.5rem clamp(0.375rem, 1.5vw, 0.75rem);
	gap: 0.25rem;
	font-size: 0.875rem;
	font-weight: 600;
}

.selection-mark {
	opacity: 0;
	color: var(--bulma-link);
	transition: opacity var(--casa-feedback-duration) ease-out;
}

.theme-option input:checked + .theme-card .selection-mark {
	opacity: 1;
}

.drive-path {
	overflow-wrap: anywhere;
}

.preference-row :deep(.switch) {
	flex: none;
	margin: 0;
}

.password-settings summary {
	cursor: pointer;
	list-style: none;
}

.password-settings summary::-webkit-details-marker {
	display: none;
}

.password-settings summary .mdi {
	transition: transform var(--casa-transition-duration) var(--casa-transition-easing);
}

.password-settings[open] summary .mdi {
	transform: rotate(180deg);
}

.password-settings[open] form {
	animation: files-reveal var(--casa-transition-duration) ease-out;
}

.password-settings form {
	max-width: 28rem;
	padding: 0 var(--panel-padding) var(--panel-padding);
}

.settings-panel :deep(.button) {
	height: auto;
	min-height: 2.5em;
	white-space: normal;
}

.factor-heading {
	margin-bottom: 0.75rem;
}

.settings-pill {
	padding: 0.125rem 0.625rem;
	border-radius: 1rem;
	background: var(--casa-surface-sunken);
	color: var(--casa-text-secondary);
	font-size: 0.8125rem;
	font-weight: 600;
}

.settings-pill.is-enabled {
	background: var(--casa-primary-tint);
	color: var(--casa-text-emphasis);
}
</style>
