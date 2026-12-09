import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

const compressible = /\.(?:js|css|svg)$/i
const minSize = 1024
const largeAsset = 64 * 1024

// Run once during the build. Only the generated frontend directory is processed.
export async function compressAssets(directory) {
	for (const name of await readdir(directory, { recursive: true })) {
		if (!compressible.test(name))
			continue
		const path = join(directory, name)
		const source = await readFile(path)
		if (source.length < minSize)
			continue
		// Spend extra build time on the large bundles that dominate startup.
		const quality = source.length >= largeAsset
			? 10
			: 5
		const brotli = brotliCompressSync(source, {
			params: { [constants.BROTLI_PARAM_QUALITY]: quality },
		})
		await writeFile(`${path}.br`, brotli)
		await writeFile(`${path}.gz`, gzipSync(source, { level: 9 }))
	}
}

export function acceptedEncodings(header) {
	const weights = new Map()
	for (const item of header.toLowerCase().split(',')) {
		const [name, weight] = item.trim().split(/\s*;\s*q\s*=\s*/)
		weights.set(name, weight === undefined
			? 1
			: Number(weight))
	}
	const quality = name => weights.get(name) ?? weights.get('*') ?? 0
	return ['br', 'gzip']
		.filter(name => quality(name) > 0 && quality(name) <= 1 && quality(name) >= (weights.get('identity') ?? 0))
		.sort((a, b) => quality(b) - quality(a))
}

export async function staticAsset(filename, info, acceptEncoding = '') {
	if (!compressible.test(filename) || info.size < minSize)
		return { filename, size: info.size }

	const vary = { Vary: 'Accept-Encoding' }
	for (const encoding of acceptedEncodings(acceptEncoding)) {
		const path = filename + (encoding === 'br'
			? '.br'
			: '.gz')
		try {
			const variant = await stat(path)
			if (variant.isFile()) {
				return {
					filename: path,
					size: variant.size,
					headers: { ...vary, 'Content-Encoding': encoding },
				}
			}
		} catch (error) {
			// Older builds and development assets may have only the original file.
			if (error.code !== 'ENOENT')
				throw error
		}
	}
	return { filename, size: info.size, headers: vary }
}
