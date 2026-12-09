import { linter, lintGutter } from '@codemirror/lint'

// Load only the validator for the file being edited. A failed optional
// download must not prevent a document from opening or being saved.
async function validate(ext, source) {
	switch (ext) {
		case 'css': {
			const { CSSLint } = await import('csslint')
			return CSSLint.verify(source).messages
		}
		case 'js':
		case 'mjs':
		case 'cjs': {
			const { JSHINT } = await import('jshint')
			JSHINT(source, { esversion: 11 })
			return JSHINT.errors.filter(Boolean).map(error => ({
				line: error.line,
				col: error.character,
				message: error.reason,
				type: error.code?.startsWith('W')
					? 'warning'
					: 'error',
			}))
		}
		case 'htm':
		case 'html': {
			const { HTMLHint } = await import('htmlhint')
			return HTMLHint.verify(source)
		}
		case 'json': {
			const { default: json } = await import('jsonlint-mod')
			try {
				json.parse(source)
			} catch (error) {
				return [
					{ line: Number(error.message.match(/line (\d+)/)?.[1]) || 1, message: error.message },
				]
			}
			return []
		}
		case 'yaml':
		case 'yml': {
			const { loadAll } = await import('js-yaml')
			try {
				loadAll(source)
			} catch (error) {
				return [
					{ line: (error.mark?.line || 0) + 1, col: (error.mark?.column || 0) + 1, message: error.reason || error.message },
				]
			}
			return []
		}
		default:
			return []
	}
}

export function fileLint(filename) {
	const ext = filename.split('.').pop().toLowerCase()
	if (![
		'css',
		'js',
		'mjs',
		'cjs',
		'htm',
		'html',
		'json',
		'yaml',
		'yml',
	].includes(ext)) {
		return []
	}
	return [
		lintGutter(),
		linter(async ({ state }) => {
			const doc = state.doc
			const issues = await validate(ext, doc.toString()).catch(() => [])
			return issues.map((issue) => {
				const line = doc.line(Math.max(1, Math.min(doc.lines, issue.line || 1)))
				const from = Math.max(line.from, Math.min(line.to, line.from + (issue.col || 1) - 1))
				return {
					from,
					to: Math.min(line.to, from + 1),
					severity: issue.type === 'warning'
						? 'warning'
						: 'error',
					message: issue.message,
				}
			})
		}),
	]
}
