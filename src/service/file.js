import { api } from './service.js'

const PREFIX = '/file'

const file = {

	// get file content
	getContent(path) {
		return api.get(`${PREFIX}/content`, {
			path,
			timestamp: Date.now(),
		})
	},

	// download single file
	download(path) {
		return api.getText(PREFIX, {
			path,
			timestamp: Date.now(),
		})
	},

	// create file
	create(path) {
		return api.post(`${PREFIX}`, {
			path,
		})
	},

	// rename file
	rename(old_path, new_path) {
		return api.put(`${PREFIX}/name`, {
			old_path,
			new_path,
		})
	},

	// update file
	update(path, content, version) {
		return api.put(`${PREFIX}`, {
			path,
			content,
			...(version && { version }),
		})
	},

	connectSmbDrive(drive) {
		return api.post(`${PREFIX}/smb-drives`, drive)
	},

	renameSmbDrive(name, displayName) {
		return api.put(`${PREFIX}/smb-drives`, { name, displayName })
	},

	disconnectSmbDrive(name) {
		return api.delete(`${PREFIX}/smb-drives`, { name })
	},

	getRoots() {
		return api.get(`${PREFIX}/roots`)
	},

}

export default file
