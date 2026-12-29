<template>
	<div>
		<p class="settings__hint">
			{{ t('cloudink', 'Cloudink version {version}', { version }) }}
		</p>
		<div class="settings__row">
			<button type="button" class="lb-pill" @click="tour.show()">
				{{ t('cloudink', 'Show the welcome tour') }}
			</button>
		</div>
		<p class="settings__hint about__links">
			<ExternalLink :href="links.documentation">
				{{ t('cloudink', 'Documentation') }}
			</ExternalLink>
			<ExternalLink :href="links.source">
				{{ t('cloudink', 'Source code') }}
			</ExternalLink>
			<ExternalLink :href="links.issues">
				{{ t('cloudink', 'Report a problem') }}
			</ExternalLink>
			<ExternalLink :href="links.licence">
				{{ t('cloudink', 'Licence: AGPL-3.0 or later') }}
			</ExternalLink>
		</p>
		<p class="settings__hint">
			{{ t('cloudink', 'Do you like Cloudink?') }}
			<ExternalLink :href="links.appStore">
				{{ t('cloudink', 'Rate it in the Nextcloud app store') }}
			</ExternalLink>
		</p>
		<p class="settings__hint">
			{{ t('cloudink', 'With thanks to the fonts Nunito and Lora, to Material Design Icons and, if you switch them on, to Open-Meteo and OpenStreetMap.') }}
		</p>
	</div>
</template>

<script>
import { loadState } from '@nextcloud/initial-state'
import ExternalLink from '../ExternalLink.vue'
import { useTourStore } from '../../stores/tour.js'
import { LINKS } from '../../utils/links.js'

export default {
	name: 'AboutCard',
	components: { ExternalLink },

	data() {
		return { links: LINKS, version: loadState('cloudink', 'version', '') }
	},

	computed: {
		tour() {
			return useTourStore()
		},
	},
}
</script>

<style scoped lang="scss">
.about__links {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 16px;
}
</style>
