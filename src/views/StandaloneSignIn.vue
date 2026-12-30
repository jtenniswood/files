<template>
	<StandaloneAuthLayout :title="title">
		<template v-if="oidcEnabled">
			<p v-if="error" class="files-auth-warning" role="alert">{{ error }}</p>
			<a class="button files-auth-action" :href="oidcSignInUrl">Continue with SSO</a>
		</template>
		<form v-else :aria-busy="busy" @submit.prevent="submit">
			<div v-show="!requiresCode" class="field">
				<label class="label" for="files-password">Password</label>
				<input id="files-password" ref="passwordField" v-model="password" class="input" type="password" :disabled="requiresCode"
					:autocomplete="needsSetup ? 'new-password' : 'current-password'" :minlength="needsSetup ? 12 : undefined"
					:aria-describedby="needsSetup ? 'files-password-hint' : undefined" required>
				<p v-if="needsSetup" id="files-password-hint" class="help">Use at least 12 characters.</p>
			</div>
			<div v-if="needsSetup" class="field">
				<label class="label" for="files-confirm">Confirm password</label>
				<input id="files-confirm" v-model="confirmation" class="input" type="password" autocomplete="new-password" required>
			</div>
			<div v-if="needsSetup && setupCodeRequired" class="field">
				<label class="label" for="files-setup-code">Setup code</label>
				<input id="files-setup-code" v-model="setupCode" class="input" autocomplete="off" maxlength="32"
					aria-describedby="files-setup-code-hint" required>
				<p id="files-setup-code-hint" class="help">Find the setup code in the server logs with <code>docker compose logs files</code>.</p>
			</div>
			<div v-if="requiresCode" class="field">
				<label class="label" for="files-sign-in-code">Authenticator or recovery code</label>
				<input id="files-sign-in-code" ref="factorField" v-model="code" class="input" autocomplete="one-time-code" maxlength="23" required>
			</div>
			<p v-if="error" class="files-auth-warning" role="alert">{{ error }}</p>
			<button class="button files-auth-action" :class="{ 'is-loading': busy }" :disabled="busy" type="submit">
				{{ needsSetup ? 'Set password' : 'Sign in' }}
			</button>
			<button v-if="requiresCode" class="button is-ghost is-fullwidth files-auth-back" :disabled="busy" type="button" @click="resetCode">
				Back to sign in
			</button>
		</form>
	</StandaloneAuthLayout>
</template>

<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import StandaloneAuthLayout from './StandaloneAuthLayout.vue'
import { filesAccountRequest } from '@/service/filesAccounts'

const props = defineProps({ needsSetup: Boolean, setupCodeRequired: Boolean, oidcEnabled: Boolean })
const emit = defineEmits(['complete', 'refresh'])
const route = useRoute()
const password = ref('')
const confirmation = ref('')
const setupCode = ref('')
const code = ref('')
const requiresCode = ref(false)
const error = ref('')
const busy = ref(false)
const passwordField = ref(null)
const factorField = ref(null)
const title = computed(() => {
	if (props.needsSetup)
		return 'Set up Files'
	return requiresCode.value ? 'Verify your sign-in' : 'Sign in to Files'
})
const oidcSignInUrl = computed(() => `/v1/auth/oidc/start?${new URLSearchParams({ returnTo: `#${route.fullPath}` })}`)

onMounted(() => {
	if (window.matchMedia('(pointer: fine)').matches)
		passwordField.value?.focus()
	if (props.oidcEnabled) {
		const url = new URL(window.location.href)
		const status = url.searchParams.get('oidc')
		if (status === 'failed')
			error.value = 'Single sign-on failed. Try again or check that your account has access.'
		if (status === 'unavailable')
			error.value = 'Files could not reach the sign-in provider. Try again.'
		if (error.value) {
			url.searchParams.delete('oidc')
			window.history.replaceState(window.history.state, '', url)
		}
	}
})

function resetCode() {
	requiresCode.value = false
	password.value = ''
	code.value = ''
	error.value = ''
	nextTick(() => passwordField.value?.focus())
}

async function submit() {
	if (busy.value)
		return
	error.value = ''
	if (props.needsSetup && password.value !== confirmation.value) {
		error.value = 'The passwords do not match.'
		return
	}
	busy.value = true
	try {
		const result = await filesAccountRequest(props.needsSetup ? 'setup' : 'login', {
			method: 'POST',
			body: { password: password.value, code: code.value.trim(), setupCode: setupCode.value.trim() },
		})
		if (result.requiresCode) {
			requiresCode.value = true
			nextTick(() => factorField.value?.focus())
			return
		}
		emit('complete', result.user)
	} catch (cause) {
		if (cause.status === 409 && props.needsSetup) {
			emit('refresh')
		} else {
			error.value = cause.message
			code.value = ''
		}
	} finally {
		busy.value = false
	}
}
</script>

<style scoped>
.field {
	margin-bottom: 1rem;
}

.label {
	margin-bottom: 0.4rem;
	color: var(--files-auth-ink);
	font-size: 0.9rem;
	font-weight: 650;
}

.input {
	min-height: 3rem;
	border-color: var(--files-auth-field-border);
	border-radius: 0.65rem;
	background: var(--files-auth-field);
	color: var(--files-auth-ink);
}

.input:focus {
	border-color: var(--files-auth-accent);
	outline: 1px solid var(--files-auth-accent);
}

.help {
	color: var(--files-auth-muted);
}

.help code {
	background: var(--files-auth-tint);
	color: var(--files-auth-ink);
	overflow-wrap: anywhere;
}

.files-auth-back {
	margin-top: 0.5rem;
	color: var(--files-auth-accent);
}
</style>
