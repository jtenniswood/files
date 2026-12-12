export function* mountEntries(mountInfo) {
	for (const line of mountInfo.split('\n')) {
		const [fields, filesystem] = line.split(' - ')
		const path = fields.split(' ')[4]?.replace(/\\(040|011|012|134)/g, (_, octal) => String.fromCharCode(Number.parseInt(octal, 8)))
		const [type, source] = filesystem?.split(' ') ?? []
		if (path)
			yield { path, type, source }
	}
}
