import { spawnSync } from 'node:child_process'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { compressAssets } from './assets.mjs'

const build = spawnSync(process.execPath, [
	fileURLToPath(new URL('../node_modules/@vue/cli-service/bin/vue-cli-service.js', import.meta.url)),
	'build',
	'--dest',
	'build/file-browser',
], {
	env: { ...process.env, VUE_APP_STANDALONE_FILES: '1' },
	stdio: 'inherit',
})
if (build.error)
	throw build.error
process.exitCode = build.status ?? 1
if (build.status === 0) {
	compressAssets('build/file-browser').catch((error) => {
		console.error('Failed to compress frontend assets', error)
		process.exitCode = 1
	})
}
