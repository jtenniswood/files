// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import file from './file.js'
import { instance } from './service.js'

vi.mock('@/router', () => ({
	default: {
		replace() {},
	},
}))
vi.mock('@/store', () => ({
	default: {
		commit() {},
	},
}))

it.each([
	'{"id":9007199254740993, "id":42}\n',
	'"quoted"\n',
	'1.2000\n',
	'',
])('reads editor source verbatim: %j', async (data) => {
	const path = '/DATA/notes & details.txt'
	instance.defaults.adapter = async config => ({ config, status: 200, data })
	const response = await file.download(path)
	expect(response.config.url).toBe('/v1/file')
	expect(response.config.params.path).toBe(path)
	expect(response.data).toBe(data)
})

it('keeps the server error message when reading text fails', async () => {
	instance.defaults.adapter = async (config) => {
		throw Object.assign(new Error('413'), {
			config,
			response: { status: 413, data: '{"message":"File too large"}' },
		})
	}
	await expect(file.download('/DATA/large')).rejects.toMatchObject({
		response: {
			data: { message: 'File too large' },
		},
	})
})
