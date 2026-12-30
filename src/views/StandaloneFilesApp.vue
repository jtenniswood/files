<template>
	<template v-if="ready && user">
		<RouterView v-slot="{ Component }">
			<KeepAlive include="FilesTab">
				<component :is="Component" />
			</KeepAlive>
		</RouterView>
	</template>
	<StandaloneSignIn v-else-if="ready" :needs-setup="session.needsSetup" :setup-code-required="session.setupCodeRequired"
		:oidc-enabled="session.oidcEnabled"
		@complete="signIn" @refresh="loadSession" />
	<StandaloneAuthLayout v-else title="Files" display-title>
		<template v-if="error">
			<p class="notification is-danger is-light files-auth-warning" role="alert">{{ error }}</p>
			<button class="button is-primary files-auth-action" type="button" @click="loadSession">Try again</button>
		</template>
		<p v-else class="files-auth-message" role="status">Opening Files…</p>
	</StandaloneAuthLayout>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useStore } from 'vuex'
import StandaloneAuthLayout from './StandaloneAuthLayout.vue'
import StandaloneSignIn from './StandaloneSignIn.vue'
import { filesAccountRequest, filesSessionExpired } from '@/service/filesAccounts'

const store = useStore()
const session = ref(null)
const user = ref(null)
const ready = ref(false)
const error = ref('')
let loading = false

function signIn(account) {
	user.value = account
	store.commit('SET_USER', account)
}

async function loadSession() {
	if (loading)
		return
	loading = true
	error.value = ''
	try {
		session.value = await filesAccountRequest('session')
		if (session.value.user) {
			signIn(session.value.user)
		} else {
			user.value = null
			store.commit('CLEAR_USER')
			store.commit('SET_OPERATE_OBJECT', null)
		}
		ready.value = true
	} catch (cause) {
		error.value = cause.message
		ready.value = false
	} finally {
		loading = false
	}
}

onMounted(() => {
	window.addEventListener(filesSessionExpired, loadSession)
	loadSession()
})
onBeforeUnmount(() => window.removeEventListener(filesSessionExpired, loadSession))
</script>

<style>
.files-account-page {
	height: 100%;
	overflow-y: auto;
	padding: clamp(1rem, 4vw, 3rem);
	background: var(--bulma-scheme-main-bis);
	color: var(--bulma-text);
}
</style>
