<template>
	<div class="cal">
		<header class="cal__header">
			<button
				type="button"
				class="lb-icon-button"
				:aria-label="t('cloudink', 'Previous month')"
				@click="shift(-1)">
				<ChevronLeft :size="24" />
			</button>
			<h2 class="cal__title">
				<MonthPicker :modelValue="shownMonth" :label="monthTitle" @update:modelValue="goTo" />
			</h2>
			<button
				type="button"
				class="lb-icon-button"
				:aria-label="t('cloudink', 'Next month')"
				@click="shift(1)">
				<ChevronRight :size="24" />
			</button>
		</header>

		<p v-if="shownMonth !== today.slice(0, 7)" class="cal__back">
			<button type="button" class="lb-pill" @click="goTo(today.slice(0, 7))">
				{{ t('cloudink', 'Back to this month') }}
			</button>
		</p>

		<p v-if="error" class="cal__note" role="alert">
			{{ t('cloudink', 'The calendar could not be loaded. Try again later.') }}
			<button type="button" class="lb-pill" @click="load">
				{{ t('cloudink', 'Try again') }}
			</button>
		</p>

		<p v-if="memoriesFailed" class="cal__note" role="status">
			{{ t('cloudink', 'Memories did not answer, so photos come from your photo folder.') }}
		</p>

		<table class="cal__grid">
			<caption class="hidden-visually">
				{{ monthTitle }}
			</caption>
			<thead>
				<tr>
					<th
						v-for="weekday in weekdays"
						:key="weekday.long"
						class="cal__weekday"
						scope="col">
						<span aria-hidden="true">{{ weekday.short }}</span>
						<span class="hidden-visually">{{ weekday.long }}</span>
					</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="(week, row) in weeks" :key="row">
					<td v-for="(day, column) in week" :key="day ?? `pad-${column}`">
						<router-link
							v-if="day"
							class="cal__cell"
							:class="cellClass(day)"
							:to="dayRoute(day)"
							:aria-current="day === today ? 'date' : undefined"
							:aria-label="cellLabel(day)">
							<img
								v-if="photos[day]"
								class="cal__photo"
								:src="thumb(photos[day])"
								alt=""
								loading="lazy">
							<span class="cal__num">{{ Number(day.slice(8)) }}</span>
							<!-- A face besides the colour, so the mood is readable without telling colours apart -->
							<component :is="moodIcon(day)" v-if="entries[day]?.mood" :size="16" />
							<span v-else-if="entries[day]" class="cal__dot" />
							<MicrophoneOutline v-else-if="recordings[day]" :size="14" />
						</router-link>
					</td>
				</tr>
			</tbody>
		</table>

		<p class="cal__note">
			{{ countText }}
		</p>
	</div>
</template>

<script>
import { getDayNames, getDayNamesMin, getFirstDay, n, t } from '@nextcloud/l10n'
import ChevronLeft from 'vue-material-design-icons/ChevronLeft.vue'
import ChevronRight from 'vue-material-design-icons/ChevronRight.vue'
import MicrophoneOutline from 'vue-material-design-icons/MicrophoneOutline.vue'
import MonthPicker from '../components/MonthPicker.vue'
import { fetchRange } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { addDays, formatDate, monthGrid, todayIso } from '../utils/dates.js'
import { isMonth, previewUrl } from '../utils/journal.js'
import { moodByValue } from '../utils/mood.js'
import { journalPages } from '../utils/photos.js'

export default {
	name: 'CalendarView',
	components: { ChevronLeft, ChevronRight, MicrophoneOutline, MonthPicker },

	data() {
		const today = todayIso()
		// The address keeps the month, so that the way back from a day leads here again
		const shown = isMonth(this.$route.query.month) ? this.$route.query.month : today.slice(0, 7)
		return {
			memoriesFailed: false,
			today,
			year: Number(shown.slice(0, 4)),
			month: Number(shown.slice(5, 7)),
			entries: {},
			// date -> file id of its first photo
			photos: {},
			// date -> number of its voice notes
			recordings: {},
			loading: true,
			error: false,
		}
	},

	computed: {
		shownMonth() {
			return `${this.year}-${String(this.month).padStart(2, '0')}`
		},

		firstDay() {
			return getFirstDay()
		},

		weekdays() {
			const short = getDayNamesMin()
			const long = getDayNames()
			return short.map((_, i) => {
				const day = (i + this.firstDay) % 7
				return { short: short[day], long: long[day] }
			})
		},

		cells() {
			return monthGrid(this.year, this.month, this.firstDay)
		},

		weeks() {
			const weeks = []
			for (let i = 0; i < this.cells.length; i += 7) {
				weeks.push(this.cells.slice(i, i + 7))
			}
			return weeks
		},

		monthTitle() {
			const first = `${this.year}-${String(this.month).padStart(2, '0')}-01`
			return formatDate(first, { month: 'long', year: 'numeric' })
		},

		countText() {
			if (this.loading) {
				return t('cloudink', 'Loading …')
			}
			if (this.error) {
				return ''
			}
			const count = Object.keys(this.entries).length
			if (count === 0) {
				return t('cloudink', 'No entries this month yet.')
			}
			return n('cloudink', '%n entry this month', '%n entries this month', count)
		},
	},

	watch: {
		shownMonth(month) {
			this.$router.replace({ query: month === this.today.slice(0, 7) ? {} : { month } })
			this.load()
		},
	},

	created() {
		const settings = useSettingsStore()
		this.fetchPage = journalPages(settings.memories && settings.memoriesAvailable)
		this.load()
	},

	methods: {
		async load() {
			const days = this.cells.filter(Boolean)
			const from = days[0]
			const to = days[days.length - 1]
			// Answers may arrive out of order; only the newest request counts
			const request = this.requests = (this.requests ?? 0) + 1
			// Apart from the entries: looking for files may take longer
			this.loadFiles(to, request)
			this.error = false
			this.entries = {}
			this.photos = {}
			this.recordings = {}
			this.memoriesFailed = false
			this.loading = true
			try {
				const list = await fetchRange(from, to)
				if (request !== this.requests) {
					return
				}
				const map = {}
				for (const e of list) {
					map[e.date] = e
				}
				this.entries = map
				this.loading = false
			} catch (e) {
				console.error('Cloudink: could not load month', e)
				if (request === this.requests) {
					this.error = true
					this.loading = false
				}
			}
		},

		async loadFiles(last, request) {
			try {
				// The newest days up to the month's end hold all of this month
				const { days, failed } = await this.fetchPage({ before: addDays(last, 1), limit: 31 })
				if (request === this.requests) {
					this.memoriesFailed = Boolean(failed)
					this.photos = Object.fromEntries(days
						.filter((day) => day.photos.length)
						.map((day) => [day.date, day.photos[0].id]))
					this.recordings = Object.fromEntries(days
						.filter((day) => day.recordings)
						.map((day) => [day.date, day.recordings]))
				}
			} catch (e) {
				console.error('Cloudink: could not load the files of the month', e)
			}
		},

		thumb(id) {
			return previewUrl(id, 160)
		},

		goTo(month) {
			this.year = Number(month.slice(0, 4))
			this.month = Number(month.slice(5, 7))
		},

		shift(delta) {
			let m = this.month + delta
			let y = this.year
			if (m < 1) {
				m = 12
				y--
			} else if (m > 12) {
				m = 1
				y++
			}
			this.year = y
			this.month = m
		},

		dayRoute(day) {
			// The router leads today's date to "today", even after midnight
			return { name: 'day', params: { date: day } }
		},

		moodIcon(day) {
			return moodByValue(this.entries[day].mood).icon
		},

		cellClass(day) {
			const e = this.entries[day]
			return {
				'cal__cell--today': day === this.today,
				'cal__cell--future': day > this.today,
				'cal__cell--entry': Boolean(e),
				'cal__cell--photo': Boolean(this.photos[day]),
				[`cal__cell--mood-${e?.mood}`]: Boolean(e?.mood),
			}
		},

		cellLabel(day) {
			const parts = [formatDate(day)]
			const e = this.entries[day]
			if (e) {
				parts.push(e.mood ? moodByValue(e.mood).label() : t('cloudink', 'Entry written'))
			} else if (this.recordings[day]) {
				parts.push(n('cloudink', '%n voice note', '%n voice notes', this.recordings[day]))
			}
			if (this.photos[day]) {
				parts.push(t('cloudink', 'Photo'))
			}
			return parts.join(', ')
		},
	},
}
</script>

<style scoped lang="scss">
.cal {
	max-width: 720px;
	margin: 0 auto;
	padding: 32px 24px 48px;
}

.cal__header {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 12px;
	margin-bottom: 20px;
}

.cal__back {
	margin: -8px 0 14px;
	text-align: center;
}

.cal__title {
	min-width: 220px;
	margin: 0;
	text-align: center;
	font-size: 24px;
	font-weight: 700;
	color: var(--j-text);
}

// A real table, so screen readers can walk weeks and weekdays; only its look is a grid
.cal__grid {
	// the outer spacing of the table would indent it
	width: calc(100% + 16px);
	margin: 0 -8px;
	border-collapse: separate;
	border-spacing: 8px;
	table-layout: fixed;

	tr,
	tr:hover {
		background: transparent;
	}

	th,
	td {
		height: auto;
		padding: 0;
		border: none;
	}
}

.cal__weekday {
	text-align: center;
	font-size: 13px;
	font-weight: 700;
	color: var(--j-text-soft);
}

.cal__cell {
	position: relative;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	aspect-ratio: 1;
	border-radius: 50%;
	background: var(--j-surface);
	color: var(--j-text);
	text-decoration: none;
	line-height: 1.1;
	font-weight: 700;
	transition: transform 0.15s ease;

	&:hover {
		transform: scale(1.06);
	}

	// Still a link, so the number keeps enough contrast
	&--future {
		background: transparent;
		color: var(--j-text-faint);
	}

	&--today {
		outline: 3px solid var(--j-accent);
		outline-offset: 2px;
	}

	// Softened, so a month does not look like confetti
	@for $i from 1 through 5 {
		&--mood-#{$i} {
			background: color-mix(in srgb, var(--j-mood-#{$i}-bg) var(--j-mood-mix), var(--j-surface));
			color: var(--j-text);
		}
	}
}

.cal__photo {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	border-radius: 50%;
	object-fit: cover;
}

// On a photo the mood stays as the ring around it
.cal__cell--photo {
	border: 4px solid var(--j-surface);
	color: #fff;

	@for $i from 1 through 5 {
		&.cal__cell--mood-#{$i} {
			border-color: var(--j-mood-#{$i}-bg);
			color: #fff;
		}
	}

	.cal__photo {
		filter: brightness(0.72);
	}

	.cal__num,
	:deep(.material-design-icon),
	.cal__dot {
		position: relative;
		text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
	}

	.cal__dot {
		background: #fff;
	}
}

.cal__dot {
	margin-top: 4px;
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: var(--j-accent);
}

.cal__note {
	margin-top: 18px;
	text-align: center;
	color: var(--j-text-soft);
}

@media (max-width: 520px) {
	.cal {
		// below Nextcloud's menu button, which would cover "previous month"
		padding: 56px 10px 40px;
	}

	.cal__title {
		flex: 1;
		min-width: 0;
		font-size: 22px;
	}

	.cal__grid {
		width: calc(100% + 8px);
		border-spacing: 4px;
		margin: 0 -4px;
	}

	.cal__cell {
		font-size: 14px;
	}
}
</style>
