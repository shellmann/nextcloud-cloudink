<template>
	<!-- noreferrer: the other site does not learn the address of this Nextcloud -->
	<a
		class="external"
		:href="href"
		target="_blank"
		rel="noopener noreferrer">
		<slot />
		<span aria-hidden="true">↗</span>
		<span class="hidden-visually">{{ t('cloudink', '(opens in a new tab)') }}</span>
	</a>
</template>

<script>
export default {
	name: 'ExternalLink',

	props: {
		href: {
			type: String,
			required: true,
		},
	},
}
</script>

<style scoped lang="scss">
.external {
	color: inherit;
	text-decoration: underline;
	text-underline-offset: 2px;

	&:hover,
	&:focus-visible {
		color: var(--j-accent);
	}
}
</style>
