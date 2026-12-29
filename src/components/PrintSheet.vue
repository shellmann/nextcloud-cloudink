<template>
	<Teleport to="body">
		<div class="cloudink-print">
			<h1>Cloudink</h1>
			<article v-for="entry in entries" :key="entry.date" class="cloudink-print__entry">
				<h2>{{ dateText(entry.date) }}</h2>
				<p v-if="entry.mood || entry.moodWord" class="cloudink-print__mood">
					{{ moodText(entry) }}
				</p>
				<p v-for="line in details(entry)" :key="line" class="cloudink-print__details">
					{{ line }}
				</p>
				<NcRichText v-if="entry.content" :text="entry.content" useExtendedMarkdown />
			</article>
		</div>
	</Teleport>
</template>

<script>
import { t } from '@nextcloud/l10n'
import NcRichText from '@nextcloud/vue/components/NcRichText'
import { useSettingsStore } from '../stores/settings.js'
import { activityName } from '../utils/activities.js'
import { formatDate } from '../utils/dates.js'
import { moodByValue } from '../utils/mood.js'
import { describeWeather } from '../utils/weather.js'

export default {
	name: 'PrintSheet',
	components: { NcRichText },

	props: {
		entries: {
			type: Array,
			required: true,
		},
	},

	emits: ['done'],

	mounted() {
		window.addEventListener('afterprint', this.done)
		// Give the Markdown renderer and the fonts a moment
		this.timer = setTimeout(async () => {
			await document.fonts.ready
			window.print()
		}, 400)
	},

	beforeUnmount() {
		clearTimeout(this.timer)
		window.removeEventListener('afterprint', this.done)
	},

	methods: {
		done() {
			this.$emit('done')
		},

		dateText(date) {
			return formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
		},

		// What the day has besides mood and text
		details({ activities, place, weather }) {
			const known = new Map(useSettingsStore().activities.map((activity) => [activity.id, activity]))
			const names = (activities ?? []).map((id) => activityName(known.get(id) ?? { id }))
			const where = place && (place.name || (place.lat !== undefined && `${place.lat}, ${place.lon}`))
			return [
				names.length > 0 && `${t('cloudink', 'Activities')}: ${names.join(', ')}`,
				where && `${t('cloudink', 'Place')}: ${where}`,
				weather && `${t('cloudink', 'Weather')}: ${describeWeather(weather).text}`,
			].filter(Boolean)
		},

		moodText(entry) {
			return [moodByValue(entry.mood)?.label(), entry.moodWord].filter(Boolean).join(' · ')
		},
	},
}
</script>

<style lang="scss">
// Not scoped: the sheet lives directly in <body>
.cloudink-print {
	display: none;
}

@media print {
	html,
	body {
		position: static !important;
		height: auto !important;
		overflow: visible !important;
		background: #fff !important;
	}

	body > *:not(.cloudink-print) {
		display: none !important;
	}

	body > .cloudink-print {
		display: block;
		padding: 0;
		color: #000;
		font-family: 'Lora', serif;
		font-size: 11pt;
		line-height: 1.6;

		h1,
		h2 {
			font-family: 'Nunito', sans-serif;
			font-weight: 800;
			color: #000;
		}

		h1 {
			margin: 0;
			font-size: 20pt;
		}

		h2 {
			margin: 18pt 0 2pt;
			font-size: 13pt;
			break-after: avoid;
		}
	}

	.cloudink-print__mood {
		margin: 0 0 4pt;
		font-style: italic;
	}

	.cloudink-print__details {
		margin: 0 0 2pt;
		font-size: 9.5pt;
	}
}
</style>
