// These values are optional. Even accessing the localStorage property can
// throw in a restricted browser. Never use this for required session writes.
export function readPreference(key, storage) {
	try {
		return (storage ?? globalThis.localStorage)?.getItem(key) ?? null
	} catch {
		return null
	}
}

export function readJsonPreference(key, storage) {
	try {
		return JSON.parse(readPreference(key, storage))
	} catch {
		return null
	}
}

export function savePreference(key, value, storage) {
	try {
		(storage ?? globalThis.localStorage)?.setItem(key, value)
	} catch {
		// The in-memory choice still applies when storage is blocked or full.
	}
}

export function saveJsonPreference(key, value, storage) {
	try {
		savePreference(key, JSON.stringify(value), storage)
	} catch {
		// A value that cannot be serialized must not interrupt a store update.
	}
}

export function savedLanguage() {
	const language = readPreference('lang')
	// This value also travels in an HTTP header.
	return language && /^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$/i.test(language)
		? language
		: null
}
