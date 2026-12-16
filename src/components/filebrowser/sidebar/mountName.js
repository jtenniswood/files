export function mountDisplayName(path, sidebarNames, smbDrive) {
	return smbDrive
		? smbDrive.displayName ?? smbDrive.name
		: sidebarNames?.[path] ?? path.split('/').pop()
}
