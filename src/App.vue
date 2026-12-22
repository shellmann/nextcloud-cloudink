<template>
	<NcContent appName="cloudink">
		<NcAppNavigation>
			<template #list>
				<NcAppNavigationItem :name="t('cloudink', 'Today')" :to="{ name: 'today' }">
					<template #icon>
						<PencilOutline :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem
					:name="t('cloudink', 'Journal')"
					:to="{ name: 'journal' }"
					:active="$route.meta.section === 'journal'">
					<template #icon>
						<BookOpenPageVariantOutline :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem
					:name="t('cloudink', 'Look back')"
					:to="{ name: 'onThisDay' }"
					:active="$route.meta.section === 'lookback'">
					<template #icon>
						<History :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('cloudink', 'Search')" :to="{ name: 'search' }">
					<template #icon>
						<Magnify :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('cloudink', 'Settings')" :to="{ name: 'settings' }">
					<template #icon>
						<CogOutline :size="20" />
					</template>
				</NcAppNavigationItem>
			</template>
		</NcAppNavigation>
		<NcAppContent :pageTitle="pageTitle">
			<div class="cloudink">
				<SectionTabs v-if="$route.meta.section" :section="$route.meta.section" />
				<!-- Its own parent: a popover moved into .cloudink must not become the
				neighbour Vue inserts the next page before (blank page otherwise) -->
				<div class="cloudink__page">
					<router-view />
				</div>
			</div>
		</NcAppContent>
	</NcContent>
</template>

<script>
import { getCurrentUser } from '@nextcloud/auth'
import { showWarning } from '@nextcloud/dialogs'
import { t } from '@nextcloud/l10n'
import NcAppContent from '@nextcloud/vue/components/NcAppContent'
import NcAppNavigation from '@nextcloud/vue/components/NcAppNavigation'
import NcAppNavigationItem from '@nextcloud/vue/components/NcAppNavigationItem'
import NcContent from '@nextcloud/vue/components/NcContent'
import BookOpenPageVariantOutline from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import CogOutline from 'vue-material-design-icons/CogOutline.vue'
import History from 'vue-material-design-icons/History.vue'
import Magnify from 'vue-material-design-icons/Magnify.vue'
import PencilOutline from 'vue-material-design-icons/PencilOutline.vue'
import SectionTabs from './components/SectionTabs.vue'
import { saveEntry } from './api.js'
import { useRecordingsStore } from './stores/recordings.js'
import { useSettingsStore } from './stores/settings.js'
import { formatDate } from './utils/dates.js'
import { syncDrafts } from './utils/sync.js'

const SYNC_MS = 30000

export default {
	name: 'App',
	components: {
		NcContent,
		NcAppNavigation,
		NcAppNavigationItem,
		NcAppContent,
		PencilOutline,
		BookOpenPageVariantOutline,
		History,
		CogOutline,
		Magnify,
		SectionTabs,
	},

	computed: {
		settings() {
			return useSettingsStore()
		},

		// So browser tabs, history and screen readers tell the pages apart
		pageTitle() {
			const page = this.$route.meta.title?.(this.$route)
			return page ? `${page} - Cloudink` : 'Cloudink'
		},
	},

	async mounted() {
		this.warned = new Set()
		window.addEventListener('online', this.sync)
		// Also on pages without a day, where no recording warns
		window.addEventListener('beforeunload', this.onBeforeUnload)
		this.syncTimer = setInterval(this.sync, SYNC_MS)
		// The open day has to be known first
		await this.$router.isReady()
		await this.$nextTick()
		this.sync()
	},

	beforeUnmount() {
		window.removeEventListener('online', this.sync)
		window.removeEventListener('beforeunload', this.onBeforeUnload)
		clearInterval(this.syncTimer)
	},

	methods: {
		onBeforeUnload(event) {
			if (useRecordingsStore().unsaved) {
				event.preventDefault()
				event.returnValue = ''
			}
		},

		// Voice notes that did not reach the server yet
		async sendRecordings() {
			const recordings = useRecordingsStore()
			// Also those a closed tab left behind
			await recordings.load()
			for (const { id, date } of await recordings.sendAll()) {
				if (!this.warned.has(id)) {
					this.warned.add(id)
					showWarning(t('cloudink', 'A voice note from {date} is not uploaded yet. Open the day to see it.', { date: formatDate(date) }))
				}
			}
		},

		// Drafts of other days, left behind by a lost connection or a closed tab
		async sync() {
			const uid = getCurrentUser()?.uid
			if (!uid || this.syncing) {
				return
			}
			this.syncing = true
			this.sendRecordings()
			try {
				const { conflicts } = await syncDrafts({ uid, save: saveEntry })
				for (const date of conflicts.filter((d) => !this.warned.has(d))) {
					this.warned.add(date)
					showWarning(t('cloudink', 'The entry for {date} was changed somewhere else. Open it to choose a version.', { date: formatDate(date) }))
				}
			} catch (e) {
				console.error('Cloudink: could not send drafts', e)
			} finally {
				this.syncing = false
			}
		},
	},
}
</script>
