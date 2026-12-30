<template>
	<main class="files-auth-page">
		<section class="files-auth-panel" aria-labelledby="files-auth-title">
			<h1 id="files-auth-title" class="title is-1 files-auth-title" :class="{ 'files-auth-title-display': displayTitle }">{{ title }}</h1>
			<slot />
		</section>
		<div class="files-auth-art" aria-hidden="true">
			<img :src="artwork" alt="" width="960" height="1200" fetchpriority="high">
		</div>
	</main>
</template>

<script setup>
import artwork from '@/assets/background/files-sign-in.webp'

defineProps({
	title: { type: String, required: true },
	displayTitle: Boolean,
})
</script>

<style>
.files-auth-page {
	display: grid;
	grid-template-columns: minmax(0, 0.94fr) minmax(0, 1.06fr);
	gap: clamp(0.75rem, 2vw, 1.5rem);
	height: 100%;
	overflow-y: auto;
	padding: clamp(0.75rem, 1.5vw, 1.5rem);
	background: var(--casa-surface-sunken);
	color: var(--casa-text);
}

.files-auth-panel {
	place-self: safe center;
	width: min(calc(100% - clamp(1rem, 7vw, 7rem)), 28rem);
	min-width: 0;
	padding-block: clamp(1rem, 4vh, 2rem);
}

.files-auth-art {
	position: relative;
	min-height: 16rem;
	overflow: hidden;
	border-radius: clamp(0.875rem, 2vw, 1.5rem);
	background: var(--casa-surface-card);
}

.files-auth-art img {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: cover;
}

.files-auth-title.title {
	margin: 0 0 1.5rem;
	text-wrap: balance;
}

.files-auth-title.title.files-auth-title-display {
	margin-bottom: 2rem;
	font-size: clamp(4.5rem, 10vw, 8rem);
	letter-spacing: -0.02em;
	line-height: 0.95;
}

.files-auth-panel .button.files-auth-action {
	width: fit-content;
	max-width: 100%;
	min-height: 3rem;
	padding-inline: 1.5rem;
	white-space: normal;
}

.files-auth-panel :is(.button, .input):focus-visible {
	outline: 2px solid var(--bulma-link);
	outline-offset: 3px;
}

.files-auth-panel .files-auth-message {
	color: var(--casa-text-secondary);
	overflow-wrap: anywhere;
}

.files-auth-panel .files-auth-warning {
	margin-bottom: 1rem;
	padding: 0.7rem 0.8rem;
	font-size: 0.875rem;
	overflow-wrap: anywhere;
}

@media (max-width: 48rem) {
	.files-auth-page {
		grid-template-columns: minmax(0, 1fr);
		align-content: safe center;
		justify-items: center;
		gap: clamp(1.5rem, 5svh, 2.75rem);
		padding: 1.5rem clamp(1.25rem, 6vw, 2rem) max(1.5rem, env(safe-area-inset-bottom));
	}

	.files-auth-panel {
		width: min(100%, 28rem);
		padding-block: 0;
	}

	.files-auth-art {
		width: min(100%, 28rem);
		min-height: 0;
		aspect-ratio: 5 / 4;
	}
}
</style>
