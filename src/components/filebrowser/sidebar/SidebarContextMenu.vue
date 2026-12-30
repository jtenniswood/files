<template>
	<div ref="menu" class="dropdown file-dropdown sidebar-context-menu" popover="auto">
		<div class="dropdown-menu">
			<div class="dropdown-content" role="menu" :aria-label="label" @keydown.down.prevent="moveFocus(1)" @keydown.up.prevent="moveFocus(-1)">
				<button v-for="action in actions" :key="action.id" role="menuitem" type="button" class="dropdown-item"
					@click="$emit('select', action.id)">
					{{ action.label }}
				</button>
			</div>
		</div>
	</div>
</template>

<script>
export default {
	props: {
		label: { type: String, required: true },
		actions: { type: Array, required: true },
	},
	emits: ['select'],
	methods: {
		open(event) {
			this.close()
			const menu = this.$refs.menu
			if (!menu.showPopover)
				return
			event.preventDefault()
			const row = event.currentTarget
			const bounds = row.getBoundingClientRect()
			const keyboard = event.type === 'keydown'
			const x = keyboard ? bounds.left : event.clientX
			const y = keyboard ? bounds.bottom : event.clientY
			row.focus({ preventScroll: true })
			menu.showPopover()
			this.$nextTick(() => {
				if (!menu.matches(':popover-open'))
					return
				menu.style.left = `${Math.max(0, Math.min(x, window.innerWidth - menu.offsetWidth))}px`
				menu.style.top = `${Math.max(0, Math.min(y, window.innerHeight - menu.offsetHeight))}px`
				if (keyboard)
					menu.querySelector('button')?.focus({ preventScroll: true })
			})
		},
		moveFocus(offset) {
			const items = Array.from(this.$refs.menu.querySelectorAll('button'))
			const index = items.indexOf(document.activeElement)
			items[(index + offset + items.length) % items.length]?.focus()
		},
		close() {
			const menu = this.$refs.menu
			if (menu?.hidePopover && menu.matches(':popover-open'))
				menu.hidePopover()
		},
	},
}
</script>

<style lang="scss" scoped>
.sidebar-context-menu {
	display: none;
	position: fixed;
	inset: auto;
	margin: 0;
	padding: 0;
	border: 0;
	background: transparent;
	font-size: 1rem;
	overflow: visible;

	&:popover-open {
		display: block;
		animation: fadeIn var(--casa-feedback-duration) ease-out;
	}

	.dropdown-menu {
		display: block;
		position: static;
		padding: 0;
	}

	.dropdown-item:focus {
		outline: 2px solid currentColor;
		outline-offset: -2px;
	}
}
</style>
