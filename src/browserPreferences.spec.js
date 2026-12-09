// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { readJsonPreference, savedLanguage, saveJsonPreference } from './browserPreferences'
import { readAppLaunchPreference } from './mixins/app/appLaunchPreference'
import { readThemePreference, setThemePreference } from './mixins/app/themePreference'

afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	localStorage.clear()
})

it.each(['{', 'null', '{}', '"a drive"'])('opens with safe defaults when the drive cache contains %s', async (raw) => {
	localStorage.setItem('networkStorage', raw)
	localStorage.setItem('casaos-filebrowser-sort', '{"sort":"size","order":"desc"}')
	vi.resetModules()
	const { default: state } = await import('./store/state')
	expect(state.networkStorage).toEqual([])
	expect(state.sort).toBe('size')
	expect(state.order).toBe('desc')
})

it('applies choices in memory when a browser denies access to localStorage', async () => {
	const broken = () => {
		throw new Error('Storage denied')
	}
	vi.stubGlobal('localStorage', { getItem: broken, setItem: broken })
	vi.resetModules()
	const { default: state } = await import('./store/state')
	const { default: mutations } = await import('./store/mutations')
	expect(state.networkStorage).toEqual([])
	expect(state.user.role).toBe('')
	expect(readAppLaunchPreference().inIframe).toBe(true)
	expect(readThemePreference(undefined, 'light')).toBe('light')
	expect(savedLanguage()).toBeNull()
	setThemePreference('dark')
	expect(document.documentElement.dataset.theme).toBe('dark')
	mutations.SET_NETWORK_STORAGE(state, ['archive'])
	mutations.SET_SHOW_HIDDEN_FILES(state, true)
	expect(state.networkStorage).toEqual(['archive'])
	expect(state.showHiddenFiles).toBe(true)
})

it('keeps existing JSON formats and ignores an invalid HTTP language header', () => {
	const records = [
		{ name: 'archive', path: '/DATA/Archive' },
	]
	saveJsonPreference('networkStorage', records)
	expect(readJsonPreference('networkStorage')).toEqual(records)
	localStorage.setItem('lang', 'fr_fr')
	expect(savedLanguage()).toBe('fr_fr')
	localStorage.setItem('lang', 'en_us\ninvalid')
	expect(savedLanguage()).toBeNull()
})
