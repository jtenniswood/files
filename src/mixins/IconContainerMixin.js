// A single observer serves both views. Non-image rows never register a target.
const pending = new WeakMap()
let observer

function onVisibility(entries) {
	for (const { target, isIntersecting } of entries) {
		if (!isIntersecting)
			continue
		observer.unobserve(target)
		pending.get(target)?.()
		pending.delete(target)
	}
}

export default {
	props: {
		item: {},
	},
	data() {
		return {
			isLoaded: false,
			thumbnailUrl: '',
			isWide: true,
		}
	},
	computed: {
		isShared() {
			const extensions = this.item.extensions
			return extensions?.samba_shared === true || extensions?.share?.shared === 'true'
		},
	},
	watch: {
		item(next, previous) {
			if (next.path !== previous.path || next.date !== previous.date || next.is_dir !== previous.is_dir)
				this.observeThumbnail()
		},
	},
	mounted() {
		this.observeThumbnail()
	},
	beforeUnmount() {
		this.stopObserving()
	},
	methods: {
		stopObserving() {
			if (pending.delete(this.$el))
				observer.unobserve(this.$el)
		},
		observeThumbnail() {
			this.stopObserving()
			this.isLoaded = false
			this.thumbnailUrl = ''
			if (!this.hasThumb(this.item))
				return
			observer ??= new IntersectionObserver(onVisibility)
			pending.set(this.$el, this.loadThumbnail)
			observer.observe(this.$el)
		},
		loadThumbnail() {
			this.thumbnailUrl = this.getFileExt(this.item).toLowerCase() === 'svg'
				? this.getFileUrl(this.item)
				: this.getThumbUrl(this.item)
		},
		thumbnailLoaded({ target }) {
			this.isWide = target.naturalWidth > target.naturalHeight
			this.isLoaded = true
		},
	},
}
