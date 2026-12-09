import VueBreakpointMixin from '@/mixins/breakpoint'

// Keep every filename and selection target in the document for native Find
// and drag selection. Only build the interactive controls near the viewport.
const groupSize = 48
const largeFolder = 100

export default {
	mixins: [VueBreakpointMixin],
	inject: {
		filePanel: { default: null },
	},
	props: {
		listData: Array,
		isLoading: Boolean,
	},
	data() {
		return {
			nearbyRows: new Set(),
		}
	},
	computed: {
		rowGroups() {
			const groups = []
			for (let start = 0; start < this.listData.length; start += groupSize) {
				groups.push({
					start,
					items: this.listData.slice(start, start + groupSize),
				})
			}
			return groups
		},
		deferRows() {
			return this.listData.length > largeFolder && typeof IntersectionObserver !== 'undefined'
		},
		movingPaths() {
			const operation = this.$store.state.operateObject
			return new Set(operation?.type === 'move'
				? operation.item.map(item => item.from)
				: [])
		},
	},
	watch: {
		listData: {
			flush: 'post',
			handler() {
				this.cancelSelection()
				this.observeRows()
			},
		},
	},
	mounted() {
		this.observeRows()
	},
	deactivated() {
		this.cancelSelection()
	},
	beforeUnmount() {
		this.rowObserver?.disconnect()
		this.rowObserver = null
		this.cancelSelection()
	},
	methods: {
		rowVisible(index) {
			return !this.deferRows || index < groupSize || this.nearbyRows.has(index)
		},
		observeRows() {
			this.rowObserver?.disconnect()
			this.rowObserver = null
			this.nearbyRows.clear()
			if (!this.deferRows)
				return
			const observer = new IntersectionObserver((entries) => {
				if (observer !== this.rowObserver)
					return
				for (const { target, isIntersecting } of entries) {
					const index = Number(target.dataset.selectIndex)
					if (isIntersecting)
						this.nearbyRows.add(index)
					else if (!target.contains(document.activeElement))
						this.nearbyRows.delete(index)
				}
			}, {
				root: this.$el,
				rootMargin: '500px 0px',
			})
			this.rowObserver = observer
			for (const row of this.$el.querySelectorAll('[data-select-index]')) {
				if (Number(row.dataset.selectIndex) >= groupSize)
					observer.observe(row)
			}
		},

		handleCheckboxInput(value, index) {
			if (value)
				this.anchorPath = this.listData[index].path
			this.$emit('change', this.listData)
		},

		onCardClick(event, item, index) {
			if (event.target.closest('.checkbox-container'))
				return
			if (event.shiftKey) {
				// The range follows the selected file even after sorting the folder.
				let anchor = this.listData.findIndex(entry => entry.isSelected && entry.path === this.anchorPath)
				if (anchor < 0)
					anchor = this.listData.findIndex(entry => entry.isSelected)
				if (anchor < 0)
					anchor = index
				this.anchorPath = this.listData[anchor].path
				const first = Math.min(anchor, index)
				const last = Math.max(anchor, index)
				this.listData.forEach((entry, position) => {
					entry.isSelected = position >= first && position <= last
				})
				this.$emit('change', this.listData)
			} else if (event.ctrlKey || event.metaKey) {
				item.isSelected = !item.isSelected
				this.handleCheckboxInput(item.isSelected, index)
			} else {
				this.handleNormalClick(event, item)
			}
		},

		handleNormalClick(event, item) {
			const bounced = event.target.classList.contains('mdi-dots') || event.target.classList.contains('check') || event.target.classList.contains('background')
			if (!bounced) {
				if (item.is_dir) {
					this.$emit('gotoFolder', item.path)
				} else {
					this.$emit('showDetailModal', item)
				}
			}
		},

		onDragSelectionStart(event) {
			if (event.button !== 0 || event.target.closest('.table-thead, .checkbox-container, button'))
				return
			this.cancelSelection()
			const bounds = this.$refs.selection.parentElement.getBoundingClientRect()
			const keep = event.shiftKey || event.ctrlKey || event.metaKey
			this.drag = {
				x: event.clientX - bounds.left,
				y: event.clientY - bounds.top,
				initial: new Set(keep
					? this.listData.filter(item => item.isSelected)
					: []),
			}
			if (!keep && this.listData.some(item => item.isSelected)) {
				this.listData.forEach((item) => {
					item.isSelected = false
				})
				this.$emit('change', this.listData)
			}
			document.addEventListener('mousemove', this.onDragSelection)
			document.addEventListener('mouseup', this.onDragSelectionStop)
			window.addEventListener('blur', this.cancelSelection)
			this.$el.addEventListener('scroll', this.scheduleSelection)
		},

		onDragSelection(event) {
			this.drag.pointer = event
			this.scheduleSelection()
		},

		// Measure each row at most once per frame, and only while the rectangle changes.
		scheduleSelection() {
			if (this.drag.pointer && this.drag.frame == null)
				this.drag.frame = requestAnimationFrame(this.drawSelection)
		},

		drawSelection() {
			const drag = this.drag
			drag.frame = null
			const box = this.$refs.selection
			box.hidden = false
			const bounds = box.parentElement.getBoundingClientRect()
			const x = bounds.left + drag.x
			const y = bounds.top + drag.y
			const left = Math.min(x, drag.pointer.clientX)
			const top = Math.min(y, drag.pointer.clientY)
			const right = Math.max(x, drag.pointer.clientX)
			const bottom = Math.max(y, drag.pointer.clientY)
			let changed = false
			for (const row of this.$el.querySelectorAll('[data-select-index]')) {
				const item = this.listData[Number(row.dataset.selectIndex)]
				const rect = row.getBoundingClientRect()
				const inside = rect.right > left && rect.left < right && rect.bottom > top && rect.top < bottom
				const selected = inside || drag.initial.has(item)
				if (item.isSelected !== selected) {
					item.isSelected = selected
					changed = true
				}
			}
			Object.assign(box.style, {
				left: `${left - bounds.left}px`,
				top: `${top - bounds.top}px`,
				width: `${right - left}px`,
				height: `${bottom - top}px`,
			})
			if (changed)
				this.$emit('change', this.listData)
		},

		onDragSelectionStop() {
			// A quick mouseup can precede the pending animation frame.
			if (this.drag.frame != null) {
				cancelAnimationFrame(this.drag.frame)
				this.drawSelection()
			}
			this.cancelSelection()
		},

		cancelSelection() {
			if (!this.drag)
				return
			if (this.drag.frame != null)
				cancelAnimationFrame(this.drag.frame)
			this.drag = null
			this.$refs.selection.hidden = true
			document.removeEventListener('mousemove', this.onDragSelection)
			document.removeEventListener('mouseup', this.onDragSelectionStop)
			window.removeEventListener('blur', this.cancelSelection)
			this.$el.removeEventListener('scroll', this.scheduleSelection)
		},

		getCardState(item) {
			return this.movingPaths.has(item.path)
		},
	},
}
