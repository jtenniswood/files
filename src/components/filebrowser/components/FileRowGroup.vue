<template>
	<slot v-for="(item, offset) in items" :key="item.path" :item="item" :index="start + offset" />
</template>

<script setup>
// A separate render scope keeps scrolling and selection changes local to
// a small group. The slot adds no wrappers to the grid or table layout.
defineProps({
	items: { type: Array, required: true },
	start: { type: Number, required: true },
})
</script>
