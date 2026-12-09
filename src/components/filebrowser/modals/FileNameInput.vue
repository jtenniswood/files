<template>
	<b-field :message="errors" :type="errors ? 'is-danger' : 'is-success'" class="mt-5 has-text-light" expanded>
		<b-input ref="input" :model-value="modelValue" :disabled="disabled"
			@keyup.enter="$emit('submit')" @update:model-value="$emit('update:modelValue', $event.replace(/\//g, ''))" />
	</b-field>
</template>

<script setup>
import { onMounted, useTemplateRef } from 'vue'

defineProps({
	modelValue: { type: String, required: true },
	disabled: Boolean,
	errors: String,
})
defineEmits(['submit', 'update:modelValue'])

const input = useTemplateRef('input')
onMounted(() => input.value.getElement().select())
</script>
