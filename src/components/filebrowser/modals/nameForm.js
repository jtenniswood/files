import { fileErrorMessage, reportFileError, requireSuccess } from '../fileOperations'

// The button and Enter key share the same guards. Never pass dot segments
// to path.join, which would turn them into a different folder.
export const nameForm = {
	data() {
		return { isSubmitting: false, errors: '' }
	},
	computed: {
		canSubmitName() {
			return !this.isSubmitting && Boolean(this.fileName)
				&& this.fileName !== '.' && this.fileName !== '..' && !this.fileName.includes('/')
				&& !this.missingShareAccount
		},
	},
	mounted() {
		this.$nextTick(() => this.$refs.nameInput?.getElement().select())
	},
	methods: {
		async submitName() {
			if (!this.canSubmitName)
				return
			if (this.item?.name === this.fileName) {
				this.$emit('close')
				return
			}
			this.isSubmitting = true
			this.errors = ''
			try {
				const { request, afterCreate } = this.nameRequest(this.fileName)
				requireSuccess(await request)
				// Retrying creation after a secondary action failed would try
				// to create an already existing folder.
				if (afterCreate) {
					try {
						await afterCreate()
					} catch (error) {
						reportFileError(this, error)
					}
				}
				this.$emit('reload')
				this.$emit('close')
			} catch (error) {
				this.errors = fileErrorMessage(error, this.$t('Something went wrong.'))
			} finally {
				this.isSubmitting = false
			}
		},
	},
}
