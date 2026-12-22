<template>
	<div class="oneday">
		<header class="oneday__header">
			<h2 class="oneday__title">
				{{ t('cloudink', 'One day a year') }}
			</h2>
			<div class="oneday__date">
				{{ dayName }}
			</div>
		</header>

		<p class="oneday__intro">
			{{ t('cloudink', 'Write about the same day every year and watch life change. Christa Wolf did this for over forty years.') }}
			<ExternalLink :href="links.christaWolf">
				{{ t('cloudink', 'Her book "One Day a Year"') }}
			</ExternalLink>
		</p>

		<p class="oneday__intro">
			<router-link class="oneday__change" :to="{ name: 'settings', hash: '#anniversary' }">
				{{ t('cloudink', 'Choose a different day in Settings') }}
			</router-link>
		</p>

		<p v-if="state === 'error'" class="oneday__note" role="alert">
			{{ t('cloudink', 'The entries could not be loaded. Try again later.') }}
			<button type="button" class="lb-pill" @click="load">
				{{ t('cloudink', 'Try again') }}
			</button>
		</p>
		<p v-else-if="state === 'loading'" class="oneday__note">
			{{ t('cloudink', 'Loading …') }}
		</p>
		<template v-else>
			<p v-if="isToday" class="oneday__today">
				{{ t('cloudink', 'Today is your day.') }}
				<router-link class="lb-pill" :to="{ name: 'today' }">
					{{ t('cloudink', 'Write about today') }}
				</router-link>
			</p>
			<p v-if="entries.length === 0" class="oneday__note">
				{{ t('cloudink', 'No entry for this day yet.') }}
			</p>
			<button
				v-if="entries.length"
				type="button"
				class="lb-pill oneday__print"
				:disabled="printing"
				@click="printing = true">
				{{ t('cloudink', 'Print or save as PDF') }}
			</button>
			<PrintSheet v-if="printing" :entries="entries" @done="printing = false" />
			<article v-for="entry in entries" :key="entry.date" class="oneday__entry">
				<div class="oneday__head">
					<h3 class="oneday__year">
						<router-link :to="{ name: 'day', params: { date: entry.date } }">
							{{ entry.date.slice(0, 4) }}
						</router-link>
					</h3>
					<span
						v-if="entry.mood"
						class="oneday__mood"
						:class="`oneday__mood--${entry.mood}`"
						role="img"
						:aria-label="t('cloudink', 'Mood: {mood}', { mood: moodLabel(entry.mood) }, { escape: false })"
						:title="moodLabel(entry.mood)">
						<component :is="moodIcon(entry.mood)" :size="18" />
					</span>
					<span v-if="entry.moodWord" class="oneday__word">{{ entry.moodWord }}</span>
				</div>
				<EntryEditor
					v-if="entry.content"
					:modelValue="entry.content"
					:label="t('cloudink', 'Entry from {date}', { date: formatDate(entry.date) })"
					readonly />
			</article>
		</template>
	</div>
</template>

<script>
import EntryEditor from '../components/EntryEditor.vue'
import ExternalLink from '../components/ExternalLink.vue'
import PrintSheet from '../components/PrintSheet.vue'
import { fetchAnniversary } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { formatDate, todayIso } from '../utils/dates.js'
import { LINKS } from '../utils/links.js'
import { moodByValue } from '../utils/mood.js'

export default {
	name: 'OneDayView',
	components: { EntryEditor, ExternalLink, PrintSheet },

	data() {
		return { entries: [], state: 'loading', printing: false, links: LINKS }
	},

	computed: {
		anniversary() {
			return useSettingsStore().anniversary
		},

		// 2028 is a leap year, so 29 February can be named
		dayName() {
			return formatDate(`2028-${this.anniversary}`, { day: 'numeric', month: 'long' })
		},

		isToday() {
			return todayIso().slice(5) === this.anniversary
		},
	},

	mounted() {
		this.load()
	},

	methods: {
		async load() {
			this.state = 'loading'
			try {
				// A change of the day in the settings may still be on its way
				await useSettingsStore().queue
				this.entries = await fetchAnniversary()
				this.state = 'done'
			} catch (e) {
				console.error('Cloudink: could not load the day of the year', e)
				this.state = 'error'
			}
		},

		moodIcon(value) {
			return moodByValue(value)?.icon
		},

		formatDate,

		moodLabel(value) {
			return moodByValue(value)?.label() ?? ''
		},
	},
}
</script>

<style scoped lang="scss">
.oneday {
	max-width: 760px;
	margin: 0 auto;
	padding: 32px 40px 48px;
}

.oneday__header {
	// room for the navigation toggle button on narrow screens
	padding-inline-start: 44px;
}

.oneday__title {
	margin: 0;
	font-size: 26px;
	font-weight: 700;
	color: var(--j-text);
}

.oneday__date {
	font-size: 15px;
	font-weight: 700;
	color: var(--j-question);
}

.oneday__intro,
.oneday__note {
	font-size: 14px;
	line-height: 1.6;
	color: var(--j-text-soft);
}

.oneday__change {
	color: inherit;
	text-decoration: underline;
	text-underline-offset: 2px;

	&:hover,
	&:focus-visible {
		color: var(--j-accent);
	}
}

.oneday__today {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 12px;
	font-weight: 700;
}

.oneday__print {
	margin-top: 8px;
}

.oneday__entry {
	margin-top: 14px;
	padding: 16px 20px;
	border-radius: var(--j-radius);
	background: var(--j-surface);
	box-shadow: 0 1px 0 var(--j-border);
}

.oneday__head {
	display: flex;
	align-items: center;
	gap: 10px;
}

.oneday__year {
	margin: 0;
	font-size: 20px;
	font-weight: 700;

	a {
		text-decoration: underline;
	}
}

.oneday__mood {
	display: inline-flex;
	padding: 2px;
	border-radius: 50%;

	@for $i from 1 through 5 {
		&--#{$i} {
			background: var(--j-mood-#{$i}-bg);
			color: var(--j-mood-#{$i}-fg);
		}
	}
}

.oneday__word {
	font-size: 13px;
	color: var(--j-text-soft);
}

@container (max-width: 900px) {
	.oneday {
		padding: 20px 16px 40px;
	}
}
</style>
