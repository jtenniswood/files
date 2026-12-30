// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { storeKey } from 'vuex'
import StandaloneFilesApp from './StandaloneFilesApp.vue'
import { filesAccountRequest } from '@/service/filesAccounts'

vi.mock('@/service/filesAccounts', () => ({
	filesAccountRequest: vi.fn(),
	filesSessionExpired: 'files-session-expired',
}))

enableAutoUnmount(afterEach)

it.each([
	{ user: { id: 1 }, showsFiles: true },
	{ user: null, showsFiles: false },
])('waits for the session before choosing the startup view (signed in: $showsFiles)', async ({ user, showsFiles }) => {
	const { promise, resolve } = Promise.withResolvers()
	vi.mocked(filesAccountRequest).mockReturnValueOnce(promise)
	const router = createRouter({
		history: createMemoryHistory(),
		routes: [{ path: '/files', component: { template: '<main>File browser</main>' } }],
	})
	await router.push('/files')
	const wrapper = mount(StandaloneFilesApp, {
		global: { plugins: [router], provide: { [storeKey]: { commit: vi.fn() } } },
	})

	expect(wrapper.get('[role="status"]').text()).toBe('Opening Files…')
	expect(wrapper.find('.files-auth-page').exists()).toBe(false)

	resolve({ user })
	await flushPromises()

	expect(wrapper.find('[role="status"]').exists()).toBe(false)
	expect(wrapper.find('.files-auth-page').exists()).toBe(!showsFiles)
	expect(wrapper.text()).toContain(showsFiles ? 'File browser' : 'Sign in')
})
