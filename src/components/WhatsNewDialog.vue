<template>
	<NcDialog
		:name="t('cloudink', 'What’s new in Cloudink')"
		@update:open="(open) => open || store.close()">
		<section v-for="release in store.notes" :key="release.version">
			<h3 class="whats-new__version">
				{{ t('cloudink', 'Version {version}', { version: release.version }) }}
			</h3>
			<ul class="whats-new__items">
				<li v-for="item in release.items" :key="item">
					{{ item }}
				</li>
			</ul>
		</section>
		<!-- As in Settings › About -->
		<p class="whats-new__rate">
			{{ t('cloudink', 'Do you like Cloudink?') }}
			<ExternalLink :href="links.appStore">
				{{ t('cloudink', 'Rate it in the Nextcloud app store') }}
			</ExternalLink>
		</p>
		<p>
			<ExternalLink :href="links.changelog">
				{{ t('cloudink', 'All changes on GitHub') }}
			</ExternalLink>
		</p>
		<template #actions>
			<NcButton variant="primary" @click="store.close()">
				{{ t('cloudink', 'Got it') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<script>
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import ExternalLink from './ExternalLink.vue'
import { useWhatsNewStore } from '../stores/whatsNew.js'
import { LINKS } from '../utils/links.js'

export default {
	name: 'WhatsNewDialog',
	components: { ExternalLink, NcButton, NcDialog },

	data() {
		return { links: LINKS }
	},

	computed: {
		store() {
			return useWhatsNewStore()
		},
	},
}
</script>

<style scoped lang="scss">
.whats-new__version {
	margin: 0 0 4px;
	font-size: 16px;
	font-weight: 700;
}

.whats-new__rate {
	margin-bottom: 8px;
}

.whats-new__items {
	margin: 0 0 12px;
	padding-inline-start: 20px;
	list-style: disc;
}
</style>
