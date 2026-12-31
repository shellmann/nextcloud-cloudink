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
				<NcAppNavigationItem
					:name="t('cloudink', 'Settings')"
					:to="{ name: 'settings' }"
					:active="['settings', 'privacy'].includes($route.name)">
					<template #icon>
						<CogOutline :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem
					v-if="lock.enabled"
					:name="t('cloudink', 'Lock now')"
					@click="lock.lockAll()">
					<template #icon>
						<LockOutline :size="20" />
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
					<!-- Built once somebody got in; then it stays while locked -->
					<router-view v-if="lock.opened" />
				</div>
			</div>
			<LockScreen v-if="lock.locked" />
			<WelcomeTour v-if="tour.open && lock.opened && !lock.locked" />
			<WhatsNewDialog v-if="whatsNew.notes.length && !tour.open && lock.opened && !lock.locked" />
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
import LockOutline from 'vue-material-design-icons/LockOutline.vue'
import Magnify from 'vue-material-design-icons/Magnify.vue'
import PencilOutline from 'vue-material-design-icons/PencilOutline.vue'
import LockScreen from './components/LockScreen.vue'
import SectionTabs from './components/SectionTabs.vue'
import WelcomeTour from './components/WelcomeTour.vue'
import WhatsNewDialog from './components/WhatsNewDialog.vue'
import { saveEntry } from './api.js'
import { useLockStore } from './stores/lock.js'
import { useRecordingsStore } from './stores/recordings.js'
import { useSettingsStore } from './stores/settings.js'
import { useTourStore } from './stores/tour.js'
import { useWhatsNewStore } from './stores/whatsNew.js'
import { formatDate } from './utils/dates.js'
import { syncDrafts } from './utils/sync.js'

const SYNC_MS = 30000
/** How often the time without input is looked at */
const LOCK_MS = 5000
/** What counts as somebody being there */
const INPUT = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']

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
		LockOutline,
		LockScreen,
		SectionTabs,
		WelcomeTour,
		WhatsNewDialog,
	},

	computed: {
		lock() {
			return useLockStore()
		},

		settings() {
			return useSettingsStore()
		},

		tour() {
			return useTourStore()
		},

		whatsNew() {
			return useWhatsNewStore()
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
		// The map may be switched off in another tab, or on another device
		useSettingsStore().listen()
		document.addEventListener('visibilitychange', this.onVisible)
		// Also on pages without a day, where no recording warns
		window.addEventListener('beforeunload', this.onBeforeUnload)
		this.lock.listen()
		// Also scrolling inside a part of the page
		INPUT.forEach((event) => window.addEventListener(event, this.onInput, { capture: true, passive: true }))
		this.lockTimer = setInterval(() => this.lock.check(), LOCK_MS)
		this.syncTimer = setInterval(this.sync, SYNC_MS)
		// The open day has to be known first
		await this.$router.isReady()
		await this.$nextTick()
		this.sync()
	},

	beforeUnmount() {
		window.removeEventListener('online', this.sync)
		document.removeEventListener('visibilitychange', this.onVisible)
		window.removeEventListener('beforeunload', this.onBeforeUnload)
		INPUT.forEach((event) => window.removeEventListener(event, this.onInput, { capture: true }))
		clearInterval(this.lockTimer)
		clearInterval(this.syncTimer)
	},

	methods: {
		onVisible() {
			if (document.visibilityState !== 'visible') {
				return
			}
			// Before anything else: the time may be over, e.g. after sleep
			this.lock.check()
			// The PIN may be new or gone on another device
			this.lock.refresh()
			const settings = useSettingsStore()
			if (settings.map) {
				settings.refresh()
			}
		},

		onInput() {
			this.lock.touch()
		},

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
				// A locked page shows no messages: said after unlocking
				if (!this.warned.has(id) && !this.lock.locked) {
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
				for (const date of conflicts.filter((d) => !this.warned.has(d) && !this.lock.locked)) {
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
