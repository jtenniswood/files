<template>
	<main class="files-auth-page">
		<div class="files-auth-shell">
			<div class="files-auth-art" aria-hidden="true">
				<img :src="artwork" alt="" width="1050" height="1312">
			</div>
			<section class="files-auth-panel" aria-labelledby="files-auth-title">
				<h1 id="files-auth-title" class="files-auth-title">{{ title }}</h1>
				<slot />
			</section>
		</div>
	</main>
</template>

<script setup>
import artwork from '@/assets/background/files-sign-in.webp'

defineProps({
	title: { type: String, required: true },
})
</script>

<style>
.files-auth-page {
	--files-auth-canvas: #eef3f8;
	--files-auth-glow: #dbe8f8;
	--files-auth-panel: #fff;
	--files-auth-edge: #dbe5f1;
	--files-auth-ink: #14243c;
	--files-auth-muted: #4c5f78;
	--files-auth-field: #f8fafd;
	--files-auth-field-border: #b6c4d7;
	--files-auth-tint: #e9f2ff;
	--files-auth-accent: #1853b6;
	--files-auth-button: #2158ba;
	--files-auth-button-hover: #17489f;
	--files-auth-danger: #922827;
	--files-auth-danger-bg: #fff0ef;
	--files-auth-shadow: 0 18px 52px rgb(24 58 112 / 13%), 0 2px 8px rgb(24 58 112 / 5%);
	display: grid;
	place-items: safe center;
	height: 100%;
	overflow-y: auto;
	padding: clamp(1rem, 4vw, 3rem);
	background: radial-gradient(ellipse at 50% 27%, var(--files-auth-glow), transparent 66%), var(--files-auth-canvas);
	color: var(--files-auth-ink);
}

html[data-theme='dark'] .files-auth-page {
	--files-auth-canvas: #0d1421;
	--files-auth-glow: #192b48;
	--files-auth-panel: #172233;
	--files-auth-edge: #2b3c53;
	--files-auth-ink: #edf4ff;
	--files-auth-muted: #b1c1d6;
	--files-auth-field: #111b2c;
	--files-auth-field-border: #526581;
	--files-auth-tint: #263e62;
	--files-auth-accent: #9cc6ff;
	--files-auth-button: #245ec2;
	--files-auth-button-hover: #2b68cc;
	--files-auth-danger: #ffc2ba;
	--files-auth-danger-bg: #3e232c;
	--files-auth-shadow: 0 28px 75px rgb(0 0 0 / 35%);
}

.files-auth-shell {
	width: min(100%, 26rem);
	overflow: hidden;
	border: 1px solid var(--files-auth-edge);
	border-radius: 1.25rem;
	background: var(--files-auth-panel);
	box-shadow: var(--files-auth-shadow);
}

.files-auth-art {
	position: relative;
	aspect-ratio: 2;
	background: #152d51;
}

.files-auth-art img {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: cover;
	object-position: center 43%;
}

.files-auth-panel {
	padding: clamp(1.375rem, 5vw, 2rem);
}

.files-auth-title {
	margin: 0 0 1.25rem;
	color: var(--files-auth-ink);
	font-family: system-ui, sans-serif;
	font-size: clamp(1.5rem, 4vw, 1.75rem);
	font-weight: 600;
	letter-spacing: -0.035em;
	line-height: 1.2;
	text-align: center;
	text-wrap: balance;
}

.files-auth-panel .button.files-auth-action {
	width: 100%;
	min-height: 3rem;
	border: 1px solid transparent;
	border-radius: 0.7rem;
	background: var(--files-auth-button);
	color: #fff;
	font-weight: 650;
	white-space: normal;
}

.files-auth-panel .button.files-auth-action:hover {
	background: var(--files-auth-button-hover);
	color: #fff;
}

.files-auth-panel .button:focus-visible {
	outline: 2px solid var(--files-auth-accent);
	outline-offset: 3px;
}

.files-auth-panel .files-auth-message {
	color: var(--files-auth-muted);
	text-align: center;
	overflow-wrap: anywhere;
}

.files-auth-panel .files-auth-warning {
	margin-bottom: 1rem;
	padding: 0.7rem 0.8rem;
	border-radius: 0.65rem;
	background: var(--files-auth-danger-bg);
	color: var(--files-auth-danger);
	font-size: 0.875rem;
	overflow-wrap: anywhere;
}

</style>
