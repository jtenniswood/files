import axios from 'axios'
import { ToastProgrammatic } from 'buefy'
import { savedLanguage } from '@/browserPreferences'
import i18n from '@/plugins/i18n'
import router from '@/router'
import store from '@/store'
import { filesSessionExpired } from './filesAccounts'

const standaloneFiles = process.env.VUE_APP_STANDALONE_FILES === '1'

// Files also streams long-running operations through this client.
const instance = axios.create({
	timeout: standaloneFiles ? 0 : 60000,
	headers: {
		'Content-Type': 'application/json',
	},
	withCredentials: false,
})

instance.interceptors.request.use((config) => {
	const browserLanguage = navigator.language || navigator.userLanguage || 'en-US'
	config.headers.set('Language', savedLanguage() || browserLanguage.toLowerCase().replace('-', '_'))
	if (standaloneFiles)
		return config

	const token = localStorage.getItem('access_token')
	if (config.replayed && config.headers.Authorization !== token)
		throw new Error('The session changed before the request could be retried.')
	if (token) {
		config.headers.Authorization = token
		store.commit('SET_ACCESS_TOKEN', token)
		store.commit('SET_REFRESH_TOKEN', localStorage.getItem('refresh_token'))
	}
	return config
})

function logout() {
	store.commit('SET_ACCESS_TOKEN', '')
	store.commit('SET_REFRESH_TOKEN', '')
	router.replace({ path: '/logout' })
}

const refreshPath = '/v1/users/refresh'
const publicRequests = new Set([refreshPath, '/v1/users/register', '/v1/users/login'])
let refreshing

// One shared promise settles every waiting request. A late response from a
// previous session must neither replace the next user's tokens nor log them out.
async function refreshSession(access, refresh) {
	const current = () => localStorage.getItem('access_token') === access
		&& localStorage.getItem('refresh_token') === refresh
	try {
		const { data } = await instance.post(refreshPath, { refresh_token: refresh })
		if (!current())
			return null
		const tokens = data?.data
		if (Number(data?.success) !== 200 || !tokens?.access_token || !tokens.refresh_token) {
			logout()
			return null
		}
		localStorage.setItem('access_token', tokens.access_token)
		localStorage.setItem('refresh_token', tokens.refresh_token)
		localStorage.setItem('expires_at', tokens.expires_at)
		store.commit('SET_ACCESS_TOKEN', tokens.access_token)
		store.commit('SET_REFRESH_TOKEN', tokens.refresh_token)
		return tokens.access_token
	} catch (error) {
		if (current() && error?.response?.status !== 503)
			logout()
		return null
	}
}

function refreshOnce(access, refresh) {
	if (refreshing && refreshing.access === access && refreshing.refresh === refresh)
		return refreshing.promise
	const promise = refreshSession(access, refresh).finally(() => {
		if (refreshing?.promise === promise)
			refreshing = undefined
	})
	refreshing = { access, refresh, promise }
	return promise
}

// What the box says when it refuses on account of the role (the Gateway's INSUFFICIENT_PERMISSIONS) or cannot answer (503): one
// translated toast, not one per call, and the same sentence for the callers that read the answer's `data` or `message`.
const FORBIDDEN_CODE = 10011
const SERVICE_ERROR_CODE = 500
const TOAST_QUIET_MS = 3000
const lastToast = {}
// the export of Buefy is a class: an instance without an app opens a toast outside any component
const toaster = new ToastProgrammatic()

function refuse(error, sentence) {
	const now = Date.now()
	if (!(now - (lastToast[sentence] ?? -Infinity) < TOAST_QUIET_MS)) {
		lastToast[sentence] = now
		toaster.open({
			message: i18n.global.t(sentence),
			type: 'is-danger',
			position: 'is-top',
			duration: 4000,
		})
	}
	const text = i18n.global.t(sentence)
	const body = error.response.data && typeof error.response.data === 'object'
		? error.response.data
		: {}
	error.response.data = { ...body, data: text, message: text }
}

function explainRefusal(error) {
	const status = error?.response?.status
	if (status === 403 && error.response.data?.success === FORBIDDEN_CODE) {
		refuse(error, 'You do not have the right to do this.')
	} else if (status === 503 && error.response.data?.success === SERVICE_ERROR_CODE) {
		// the Gateway's own 503; a service that answers 503 with a reason of its own keeps it for its callers
		refuse(error, 'The service is temporarily unavailable.')
	}
}

instance.interceptors.response.use(undefined, async (error) => {
	explainRefusal(error)
	const config = error?.config
	if (error?.response?.status !== 401)
		throw error
	if (standaloneFiles) {
		window.dispatchEvent(new Event(filesSessionExpired))
		throw error
	}
	if (!config || publicRequests.has(config.url))
		throw error

	const access = localStorage.getItem('access_token')
	if ((config.headers?.Authorization ?? null) !== access)
		throw error
	if (config.replayed) {
		logout()
		throw error
	}

	const token = await refreshOnce(access, localStorage.getItem('refresh_token'))
	if (!token)
		throw error
	// Reuse the caller's content type, body, cancellation and progress hooks.
	config.headers.Authorization = token
	config.replayed = true
	return instance(config)
})

function versionedUrl(prefix) {
	// default version number is /v1
	if (prefix.startsWith('http') || /^\/v[2-9]/.test(prefix)) {
		return prefix
	} else {
		return `/v1${prefix}`
	}
}

const CancelToken = axios.CancelToken
// Wrapping of axios by request type
const api = {

	get(url, data, _this) {
		url = versionedUrl(url)
		if (_this) {
			return instance.get(url, {
				params: data,
				cancelToken: new CancelToken((c) => {
					_this.cancelRequest = c
				}),
			})
		} else {
			return instance.get(url, {
				params: data,
			})
		}
	},
	// Preserve file contents even when they look like JSON, including large numbers and whitespace.
	getText(url, params) {
		return instance.get(versionedUrl(url), {
			params,
			responseType: 'text',
			transformResponse: [
				data => data,
			],
		}).catch((error) => {
			// The identity transform applies to error bodies too: hand the
			// caller the server's {message}, not a JSON string.
			const data = error.response && error.response.data
			if (typeof data === 'string') {
				try {
					error.response.data = JSON.parse(data)
				} catch {
					// not JSON: leave the text
				}
			}
			throw error
		})
	},
	post(url, data, config) {
		url = versionedUrl(url)
		return instance.post(url, data, config)
	},
	put(url, data, config) {
		url = versionedUrl(url)
		return instance.put(url, data, config)
	},
	delete(url, data) {
		url = versionedUrl(url)
		return instance.delete(url, { data })
	},
	patch(url, data) {
		url = versionedUrl(url)
		return instance.patch(url, data)
	},
}
export { api, instance }
