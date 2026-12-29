<template>
	<nav class="section-tabs" data-tour="tabs" :aria-label="label">
		<router-link
			v-for="tab in tabs"
			:key="tab.name"
			class="section-tabs__tab"
			:class="{ 'section-tabs__tab--on': $route.name === tab.name }"
			:aria-current="$route.name === tab.name ? 'page' : undefined"
			:to="{ name: tab.name }">
			{{ tab.label }}
		</router-link>
	</nav>
</template>

<script>
import { t } from '@nextcloud/l10n'
import { useSettingsStore } from '../stores/settings.js'

export default {
	name: 'SectionTabs',

	props: {
		// 'journal' or 'lookback'
		section: {
			type: String,
			required: true,
		},
	},

	computed: {
		label() {
			return this.section === 'journal' ? t('cloudink', 'Journal') : t('cloudink', 'Look back')
		},

		// Pages switched off in the settings have no tab
		tabs() {
			const settings = useSettingsStore()
			const tabs = this.section === 'journal'
				? [
						{ name: 'journal', label: t('cloudink', 'List') },
						{ name: 'calendar', label: t('cloudink', 'Calendar') },
						{ name: 'photos', label: t('cloudink', 'Photos') },
						settings.map && { name: 'map', label: t('cloudink', 'Map') },
					]
				: [
						{ name: 'onThisDay', label: t('cloudink', 'On this day') },
						{ name: 'oneDay', label: t('cloudink', 'One day a year') },
						settings.statistics && { name: 'statistics', label: t('cloudink', 'Statistics') },
					]
			return tabs.filter(Boolean)
		},
	},
}
</script>

<style scoped lang="scss">
.section-tabs {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 4px;
	// room for the navigation toggle button on narrow screens
	padding: 14px 52px 0;
}

.section-tabs__tab {
	display: inline-flex;
	align-items: center;
	min-height: 34px;
	padding: 2px 16px;
	border-radius: 999px;
	color: var(--j-text-soft);
	font-weight: 700;
	font-size: 14px;
	text-decoration: none;

	&:hover {
		background: var(--j-surface-soft);
	}

	&--on,
	&--on:hover {
		background: var(--j-accent-soft);
		color: var(--j-accent-soft-text);
	}
}

@media (max-width: 520px) {
	.section-tabs {
		gap: 0;
		padding-inline: 48px 6px;
	}

	.section-tabs__tab {
		padding: 2px 10px;
	}
}
</style>
