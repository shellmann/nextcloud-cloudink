<template>
	<div class="settings">
		<header class="settings__header">
			<h2 class="settings__title">
				{{ t('cloudink', 'Settings') }}
			</h2>
		</header>

		<section class="settings__card">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'Privacy') }}
			</h3>
			<p class="settings__hint">
				{{ t('cloudink', 'Who can read your journal, what stays in this browser, which services are asked, and a PIN lock.') }}
			</p>
			<router-link class="lb-pill settings__privacy" :to="{ name: 'privacy' }">
				{{ t('cloudink', 'Open privacy') }}
			</router-link>
		</section>

		<section class="settings__card">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'Daily reminder') }}
			</h3>
			<NcCheckboxRadioSwitch
				type="switch"
				:modelValue="store.reminder"
				@update:modelValue="store.update({ reminder: $event })">
				{{ t('cloudink', 'Remind me to write') }}
			</NcCheckboxRadioSwitch>
			<div v-if="store.reminder" class="settings__row">
				<label for="cloudink-reminder-time">{{ t('cloudink', 'Time') }}</label>
				<input
					id="cloudink-reminder-time"
					type="time"
					class="settings__time"
					:value="store.reminderTime"
					@change="onTime">
			</div>
			<p class="settings__hint">
				{{ t('cloudink', 'You get a Nextcloud notification, but only while the day is still empty.') }}
			</p>
		</section>

		<section class="settings__card">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'Mood') }}
			</h3>
			<NcCheckboxRadioSwitch
				type="switch"
				:modelValue="store.mood"
				@update:modelValue="store.update({ mood: $event })">
				{{ t('cloudink', 'Ask how I am today') }}
			</NcCheckboxRadioSwitch>
			<p class="settings__hint">
				{{ t('cloudink', 'Moods you have already entered are kept.') }}
			</p>
		</section>

		<section class="settings__card">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'Activities') }}
			</h3>
			<ActivitiesCard />
		</section>

		<section class="settings__card">
			<h3 ref="prompts" class="settings__subtitle" tabindex="-1">
				{{ t('cloudink', 'Templates') }}
			</h3>
			<TemplatesCard />
		</section>

		<section class="settings__card">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'Question of the day') }}
			</h3>
			<QuestionsCard />
		</section>

		<section class="settings__card">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'Statistics') }}
			</h3>
			<NcCheckboxRadioSwitch
				type="switch"
				:modelValue="store.statistics"
				@update:modelValue="store.update({ statistics: $event })">
				{{ t('cloudink', 'Show statistics') }}
			</NcCheckboxRadioSwitch>
		</section>

		<section ref="anniversary" class="settings__card">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'One day a year') }}
			</h3>
			<div class="settings__row">
				<label for="cloudink-anniversary-day">{{ t('cloudink', 'Day') }}</label>
				<select
					id="cloudink-anniversary-day"
					ref="anniversaryDay"
					class="settings__select"
					:value="day"
					@change="setAnniversary(month, Number($event.target.value))">
					<option v-for="d in daysInMonth" :key="d" :value="d">
						{{ d }}
					</option>
				</select>
				<label for="cloudink-anniversary-month">{{ t('cloudink', 'Month') }}</label>
				<select
					id="cloudink-anniversary-month"
					class="settings__select"
					:value="month"
					@change="setAnniversary(Number($event.target.value), day)">
					<option v-for="(name, i) in monthNames" :key="name" :value="i + 1">
						{{ name }}
					</option>
				</select>
			</div>
			<p class="settings__hint">
				{{ t('cloudink', 'On this day you get longer questions, and all years are shown together.') }}
			</p>
			<p class="settings__hint">
				{{ t('cloudink', 'The idea comes from Christa Wolf.') }}
				<ExternalLink :href="links.christaWolf">
					{{ t('cloudink', 'Her book "One Day a Year"') }}
				</ExternalLink>
			</p>
		</section>

		<section class="settings__card" data-tour="places">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'Place, weather and map') }}
			</h3>
			<NcCheckboxRadioSwitch
				type="switch"
				:modelValue="store.places"
				@update:modelValue="store.update({ places: $event })">
				{{ t('cloudink', 'Ask where I was') }}
			</NcCheckboxRadioSwitch>
			<NcCheckboxRadioSwitch
				type="switch"
				:modelValue="store.weather"
				:disabled="!store.places"
				@update:modelValue="store.update({ weather: $event })">
				{{ t('cloudink', 'Look up the weather') }}
			</NcCheckboxRadioSwitch>
			<p class="settings__hint">
				{{ t('cloudink', 'Your server then sends the coordinates, rounded to about a kilometer, and the date to open-meteo.com.') }}
				<ExternalLink :href="links.openMeteo">
					{{ t('cloudink', 'About Open-Meteo') }}
				</ExternalLink>
			</p>
			<NcCheckboxRadioSwitch
				type="switch"
				:modelValue="store.map"
				:disabled="!store.places || !store.mapAvailable || (store.mapStale && !store.map)"
				@update:modelValue="setMap">
				{{ t('cloudink', 'Show a map') }}
			</NcCheckboxRadioSwitch>
			<p v-if="!store.mapAvailable" class="settings__hint">
				{{ t('cloudink', 'The administrator\'s address for the map or the place search is not valid, so there is no map.') }}
			</p>
			<p v-else-if="store.mapStale" class="settings__hint">
				{{ t('cloudink', 'The map service changed while this page was open. Reload the page to see the new one.') }}
			</p>
			<p v-else-if="store.mapChanged && !store.map" class="settings__hint">
				{{ t('cloudink', 'The map or the place search now comes from another service. Switch the map on again if you agree.') }}
			</p>
			<p v-if="store.mapAvailable && !store.mapStale" class="settings__hint">
				{{ t('cloudink', 'The map pictures come from {service}. It learns your device\'s address, the address of this Nextcloud and which part of the map you look at.', { service: services.tileService }, { escape: false }) }}
				{{ t('cloudink', 'Your Nextcloud also asks {service} for the name of a chosen place, and of the place under the pin when you move the map by keyboard or go to your location. The position is rounded to about a hundred meters.', { service: services.searchService }, { escape: false }) }}
				{{ t('cloudink', 'When you type the name of a place, your Nextcloud asks there where it is, so that the map and the weather fit.') }}
				<ExternalLink :href="links.openStreetMap">
					{{ t('cloudink', 'About OpenStreetMap') }}
				</ExternalLink>
			</p>
		</section>

		<section class="settings__card">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'Photos') }}
			</h3>
			<div class="settings__row">
				<span>{{ store.photoFolder || t('cloudink', 'No folder chosen') }}</span>
				<button type="button" class="lb-pill" @click="chooseFolder">
					{{ t('cloudink', 'Choose folder') }}
				</button>
				<button
					v-if="store.photoFolder"
					type="button"
					class="lb-pill"
					@click="store.update({ photoFolder: '' })">
					{{ t('cloudink', 'Remove') }}
				</button>
			</div>
			<p class="settings__hint">
				{{ t('cloudink', 'Photos from this folder appear next to the day they were taken on, and under "On this day" in later years.') }}
			</p>
			<NcCheckboxRadioSwitch
				type="switch"
				:modelValue="store.memories && store.memoriesAvailable"
				:disabled="!store.memoriesAvailable"
				@update:modelValue="store.update({ memories: $event })">
				{{ t('cloudink', 'Use photos from Memories') }}
			</NcCheckboxRadioSwitch>
			<p class="settings__hint">
				{{ store.memoriesAvailable
					? t('cloudink', 'Memories knows when your photos were taken. The folder above is then only searched when Memories cannot answer.')
					: t('cloudink', 'The Memories app is not installed or not enabled for you.') }}
			</p>
			<p class="settings__hint settings__links">
				<ExternalLink v-if="!store.memoriesAvailable" :href="links.memoriesStore">
					{{ t('cloudink', 'Memories app in the app store') }}
				</ExternalLink>
				<a v-else :href="appUrl('memories')">{{ t('cloudink', 'Open Memories') }}</a>
			</p>
			<div class="settings__row">
				<span>{{ t('cloudink', 'Attachments are stored in: {folder}', { folder: store.attachmentFolder }) }}</span>
				<button type="button" class="lb-pill" @click="chooseAttachmentFolder">
					{{ t('cloudink', 'Change') }}
				</button>
			</div>
			<p class="settings__hint">
				{{ t('cloudink', 'Photos and voice notes you add to a day are ordinary files, one folder per day.') }}
			</p>
			<p v-if="store.formerAttachmentFolders.length" class="settings__hint">
				{{ t('cloudink', 'Files added earlier stay where they are and are still shown: {folders}', { folders: store.formerAttachmentFolders.join(', ') }, { escape: false }) }}
			</p>
		</section>

		<section class="settings__card">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'Also on this day') }}
			</h3>
			<NcCheckboxRadioSwitch
				type="switch"
				:modelValue="store.events"
				@update:modelValue="store.update({ events: $event })">
				{{ t('cloudink', 'Show my calendar events') }}
			</NcCheckboxRadioSwitch>
			<NcCheckboxRadioSwitch
				type="switch"
				:modelValue="store.movies && store.movieDbAvailable"
				:disabled="!store.movieDbAvailable"
				@update:modelValue="store.update({ movies: $event })">
				{{ t('cloudink', 'Show what I watched (MovieDB)') }}
			</NcCheckboxRadioSwitch>
			<p class="settings__hint">
				{{ store.movieDbAvailable
					? t('cloudink', 'Shown next to a day\'s entry. One tap adds an item to your text. Films need MovieDB 1.16 or newer.')
					: t('cloudink', 'The MovieDB app is not installed or not enabled for you.') }}
			</p>
			<p class="settings__hint settings__links">
				<ExternalLink v-if="!store.calendarAvailable" :href="links.calendarStore">
					{{ t('cloudink', 'Calendar app in the app store') }}
				</ExternalLink>
				<a v-else :href="appUrl('calendar')">{{ t('cloudink', 'Open the calendar') }}</a>
				<ExternalLink v-if="!store.movieDbAvailable" :href="links.movieDbStore">
					{{ t('cloudink', 'MovieDB app in the app store') }}
				</ExternalLink>
				<a v-else :href="appUrl('moviedb')">{{ t('cloudink', 'Open MovieDB') }}</a>
			</p>
		</section>

		<section class="settings__card">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'Export') }}
			</h3>
			<div class="settings__row">
				<a class="lb-pill" :href="zipUrl" download>
					{{ t('cloudink', 'Download as Markdown (ZIP)') }}
				</a>
			</div>
			<p class="settings__hint">
				{{ t('cloudink', 'Photos and voice notes are not in the ZIP or the PDF. They are ordinary files in your Nextcloud: for a full backup, download their folders as well.') }}
			</p>
			<p class="settings__hint settings__links">
				<a v-for="folder in backupFolders" :key="folder" :href="filesUrl(folder)">
					{{ t('cloudink', 'Open the folder {folder}', { folder }, { escape: false }) }}
				</a>
			</p>
			<div class="settings__row">
				<label for="cloudink-print-range">{{ t('cloudink', 'Period') }}</label>
				<select id="cloudink-print-range" v-model="printRange" class="settings__select">
					<option value="year">
						{{ t('cloudink', 'This year') }}
					</option>
					<option value="last">
						{{ t('cloudink', 'Last year') }}
					</option>
					<option value="all">
						{{ t('cloudink', 'Everything') }}
					</option>
				</select>
				<button
					type="button"
					class="lb-pill"
					:disabled="printing !== null"
					@click="print">
					{{ t('cloudink', 'Print or save as PDF') }}
				</button>
			</div>
			<p class="settings__hint" aria-live="polite">
				{{ exportHint }}
			</p>
		</section>

		<section class="settings__card">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'Import') }}
			</h3>
			<ImportCard />
		</section>

		<section class="settings__card" data-tour="about">
			<h3 class="settings__subtitle">
				{{ t('cloudink', 'About') }}
			</h3>
			<AboutCard />
		</section>

		<PrintSheet v-if="printing?.length" :entries="printing" @done="printing = null" />

		<p class="settings__status">
			<template v-if="store.saveState === 'error'">
				{{ t('cloudink', 'The settings could not be saved. Try again later.') }}
			</template>
		</p>
	</div>
</template>

<script>
import { getFilePickerBuilder } from '@nextcloud/dialogs'
import { t } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import ExternalLink from '../components/ExternalLink.vue'
import PrintSheet from '../components/PrintSheet.vue'
import AboutCard from '../components/settings/AboutCard.vue'
import ActivitiesCard from '../components/settings/ActivitiesCard.vue'
import ImportCard from '../components/settings/ImportCard.vue'
import QuestionsCard from '../components/settings/QuestionsCard.vue'
import TemplatesCard from '../components/settings/TemplatesCard.vue'
import { exportZipUrl, fetchAllEntries } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { formatDate } from '../utils/dates.js'
import { LINKS } from '../utils/links.js'
import { services } from '../utils/services.js'

export default {
	name: 'SettingsView',
	components: { AboutCard, ActivitiesCard, ExternalLink, ImportCard, NcCheckboxRadioSwitch, PrintSheet, QuestionsCard, TemplatesCard },

	data() {
		return {
			zipUrl: exportZipUrl(),
			links: LINKS,
			printRange: 'year',
			// null while not printing, [] while loading
			printing: null,
			// '', 'empty' or 'error'
			printResult: '',
		}
	},

	computed: {
		services,

		store() {
			return useSettingsStore()
		},

		// Where the files are that the export leaves out
		backupFolders() {
			const { attachmentFolder, formerAttachmentFolders, photoFolder } = this.store
			return [...new Set([attachmentFolder, ...formerAttachmentFolders, photoFolder].filter(Boolean))]
				.map((folder) => folder.replace(/^\//, ''))
		},

		exportHint() {
			if (this.printResult === 'empty') {
				return t('cloudink', 'There are no entries in this period.')
			}
			if (this.printResult === 'error') {
				return t('cloudink', 'The entries could not be loaded. Try again later.')
			}
			return t('cloudink', 'For a PDF, choose "Save as PDF" in the print dialog.')
		},

		month() {
			return Number(this.store.anniversary.slice(0, 2))
		},

		day() {
			return Number(this.store.anniversary.slice(3))
		},

		// 2028 is a leap year, so 29 February can be chosen
		daysInMonth() {
			return new Date(2028, this.month, 0).getDate()
		},

		monthNames() {
			return Array.from({ length: 12 }, (_, i) => formatDate(`2028-${String(i + 1).padStart(2, '0')}-01`, { month: 'long' }))
		},
	},

	mounted() {
		this.store.resetStatus()
		// Linked from the page "One day a year"
		if (this.$route.hash === '#anniversary') {
			this.$refs.anniversary.scrollIntoView({ block: 'center' })
			this.$refs.anniversaryDay.focus({ preventScroll: true })
		}
		// Linked from the templates of the Today page
		if (this.$route.hash === '#prompts') {
			this.$refs.prompts.scrollIntoView({ block: 'center' })
			this.$refs.prompts.focus({ preventScroll: true })
		}
	},

	methods: {
		filesUrl(folder) {
			return `${generateUrl('/apps/files/files')}?dir=${encodeURIComponent(`/${folder}`)}`
		},

		appUrl(app) {
			return generateUrl(`/apps/${app}/`)
		},

		// null when closed without a choice
		async pickFolder(title) {
			try {
				return await getFilePickerBuilder(title)
					.allowDirectories(true)
					.setMimeTypeFilter(['httpd/unix-directory'])
					.addButton({ label: t('cloudink', 'Choose'), variant: 'primary', callback: () => {} })
					.build()
					.pick()
			} catch {
				return null
			}
		},

		async chooseFolder() {
			const path = await this.pickFolder(t('cloudink', 'Folder with your photos'))
			if (path !== null) {
				this.store.update({ photoFolder: path || '/' })
			}
		},

		async chooseAttachmentFolder() {
			const path = await this.pickFolder(t('cloudink', 'Folder for attachments'))
			// The files as a whole are no folder for attachments
			if (path && path !== '/') {
				const folder = path.replace(/^\/+/, '')
				const former = [this.store.attachmentFolder, ...this.store.formerAttachmentFolders]
				this.store.update({ attachmentFolder: folder })
				// As the server does it, to show it right away
				this.store.formerAttachmentFolders = [...new Set(former)].filter((f) => f !== folder)
			}
		},

		async print() {
			this.printResult = ''
			this.printing = []
			try {
				const year = new Date().getFullYear() - (this.printRange === 'last' ? 1 : 0)
				const all = await fetchAllEntries()
				const entries = this.printRange === 'all' ? all : all.filter((e) => e.date.startsWith(`${year}-`))
				this.printing = entries.length ? entries : null
				this.printResult = entries.length ? '' : 'empty'
			} catch (e) {
				console.error('Cloudink: could not load the entries', e)
				this.printing = null
				this.printResult = 'error'
			}
		},

		async setMap(on) {
			await this.store.update({ map: on })
		},

		setAnniversary(month, day) {
			const last = new Date(2028, month, 0).getDate()
			const two = (n) => String(n).padStart(2, '0')
			this.store.update({ anniversary: `${two(month)}-${two(Math.min(day, last))}` })
		},

		onTime(event) {
			// An incomplete time gives an empty value: keep the old one
			if (event.target.value) {
				this.store.update({ reminderTime: event.target.value })
			}
		},
	},
}
</script>

<style scoped lang="scss">
.settings__links {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 16px;

	> a:not(.external) {
		color: inherit;
		text-decoration: underline;
		text-underline-offset: 2px;
	}
}

.settings {
	max-width: 760px;
	margin: 0 auto;
	padding: 32px 40px 48px;
}

.settings__header {
	// room for the navigation toggle button on narrow screens
	padding-inline-start: 44px;
}

.settings__title {
	margin: 0 0 18px;
	font-size: 26px;
	font-weight: 700;
	color: var(--j-text);
}

.settings__card {
	margin-bottom: 14px;
	padding: 16px 20px;
	border-radius: var(--j-radius);
	background: var(--j-surface);
	box-shadow: 0 1px 0 var(--j-border);
	// switches in the Cloudink accent instead of Nextcloud blue
	--color-primary-element: var(--j-accent);
	--color-primary-element-hover: var(--j-accent);
}

.settings__subtitle {
	margin: 0 0 8px;
	font-size: 16px;
	font-weight: 700;
	color: var(--j-question);
}

:deep(.settings__row) {
	display: flex;
	align-items: center;
	gap: 12px;
	margin: 8px 0;
	flex-wrap: wrap;
}

:deep(.settings__row .settings__time) {
	width: auto;
	margin: 0;
	padding: 4px 12px;
	border: 1px solid var(--j-border);
	border-radius: 999px;
	background: var(--j-surface);
	color: var(--j-text);
}

:deep(.settings__row .settings__select) {
	width: auto;
	margin: 0;
	border-radius: 999px;
	background-color: var(--j-surface);
	color: var(--j-text);
}

:deep(.settings__row a.lb-pill) {
	text-decoration: none;
}

:deep(.settings__hint) {
	margin: 6px 0 0;
	font-size: 14px;
	line-height: 1.6;
	color: var(--j-text-soft);
}

.settings__status {
	min-height: 22px;
	margin: 0 4px;
	font-size: 13px;
	color: var(--j-text-soft);
}

@container (max-width: 900px) {
	.settings {
		padding: 20px 16px 40px;
	}
}
</style>
