const { copyFile, mkdir, writeFile } = require('node:fs/promises')
const { join } = require('node:path')
const process = require('node:process')
const events = require('../../src/events/message_bus.js')

async function buildEvents(root, definitions) {
	// Preserve declaration order even if individual event builders finish late.
	const entries = await Promise.all(Object.values(definitions).map(async (makeEvent) => {
		const { properties, ...event } = await makeEvent()
		return {
			...event,
			// The registration API uses this spelling.
			propertyTypeList: Object.keys(properties).map(name => ({ name, discription: '', example: '' })),
		}
	}))

	const catalog = join(root, 'var/lib/casaos')
	const scripts = join(root, 'etc/casaos/start.d')
	const script = 'register-ui-events.sh'
	await Promise.all([
		mkdir(catalog, { recursive: true }),
		mkdir(scripts, { recursive: true }),
	])
	await Promise.all([
		writeFile(join(catalog, 'ui-message-bus.json'), JSON.stringify(entries, null, '\t')),
		copyFile(join(__dirname, script), join(scripts, script)),
	])
}

if (require.main === module) {
	buildEvents('build/sysroot', events).catch((error) => {
		console.error('Failed to build the dashboard event catalogue', error)
		process.exitCode = 1
	})
}

module.exports = { buildEvents }
