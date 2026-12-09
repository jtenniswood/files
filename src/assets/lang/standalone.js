import english from './en_US.json'

// Standalone Files uses the saved language and English for missing messages.
// The dashboard still needs its complete catalogue for live language switching.
export default { en_us: english }

export async function loadFilesLocale(i18n) {
	const locale = i18n.locale
	if (locale === 'en_us')
		return

	const languages = require.context('./', false, /\.json$/, 'lazy')
	const filename = languages.keys().find(name => name.slice(2, -5).toLowerCase() === locale)
	if (filename) {
		try {
			const messages = await languages(filename)
			i18n.setLocaleMessage(locale, messages.default ?? messages)
			return
		} catch {
			// A deployment can replace a language chunk between navigation and startup.
		}
	}
	i18n.locale = 'en_us'
}
