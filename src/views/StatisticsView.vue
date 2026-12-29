<template>
	<div class="stats">
		<header class="stats__header">
			<h2 class="stats__title hidden-visually">
				{{ t('cloudink', 'Statistics') }}
			</h2>
		</header>

		<p v-if="state === 'error'" class="stats__note" role="alert">
			{{ t('cloudink', 'The statistics could not be loaded. Try again later.') }}
			<button type="button" class="lb-pill" @click="load">
				{{ t('cloudink', 'Try again') }}
			</button>
		</p>
		<p v-else-if="state === 'loading'" class="stats__note">
			{{ t('cloudink', 'Loading …') }}
		</p>
		<p v-else-if="totals.count === 0" class="stats__card stats__note">
			{{ t('cloudink', 'Nothing to show yet. Tap a face on the Today page, and your mood curve starts here.') }}
		</p>

		<template v-else>
			<ul class="stats__tiles">
				<li v-for="tile in tiles" :key="tile.label" class="stats__tile">
					<span class="stats__value">{{ tile.value }}</span>
					<span class="stats__label">{{ tile.label }}</span>
				</li>
			</ul>

			<section class="stats__card">
				<div class="stats__cardhead">
					<h3 class="stats__subtitle">
						{{ t('cloudink', 'Mood curve') }}
					</h3>
					<div class="stats__units" role="group" :aria-label="t('cloudink', 'Period')">
						<button
							v-for="option in units"
							:key="option.id"
							type="button"
							class="lb-pill stats__unit"
							:class="{ 'stats__unit--active': unit === option.id }"
							:aria-pressed="unit === option.id"
							@click="unit = option.id">
							{{ option.label }}
						</button>
					</div>
				</div>
				<p class="stats__hint">
					{{ rangeText }}
				</p>
				<MoodChart
					:points="points"
					:unit="unit"
					:label="t('cloudink', 'Mood curve')"
					@resize="chartWidth = $event" />
			</section>

			<section class="stats__card">
				<h3 class="stats__subtitle">
					{{ t('cloudink', 'Weekdays') }}
				</h3>
				<p class="stats__hint">
					{{ t('cloudink', 'Compared with your average of {average}', { average: number(totals.average) }) }}
				</p>
				<ul class="stats__week">
					<li
						v-for="day in weekdays"
						:key="day.weekday"
						class="stats__day"
						:title="day.title">
						<span class="hidden-visually">{{ day.spoken }}</span>
						<span class="stats__above" aria-hidden="true">
							<span v-if="day.direction !== 'down'" class="stats__dev">{{ day.text }}</span>
							<span
								v-if="day.direction === 'up'"
								class="stats__bar stats__bar--up"
								:style="{ height: `${day.size}px` }" />
						</span>
						<span class="stats__below" aria-hidden="true">
							<template v-if="day.direction === 'down'">
								<span class="stats__bar stats__bar--down" :style="{ height: `${day.size}px` }" />
								<span class="stats__dev">{{ day.text }}</span>
							</template>
						</span>
						<span class="stats__dayname" aria-hidden="true">{{ day.name }}</span>
					</li>
				</ul>
			</section>

			<section v-if="activities.length" class="stats__card">
				<h3 class="stats__subtitle">
					{{ t('cloudink', 'Activities') }}
				</h3>
				<p class="stats__hint">
					{{ t('cloudink', 'Average mood on days with an activity, compared with the days without it. The comparison needs at least three days with a mood. That is a pattern, not proof of a cause.') }}
				</p>
				<div class="stats__scroll">
					<table class="stats__table">
						<thead>
							<tr>
								<th scope="col">
									{{ t('cloudink', 'Activity') }}
								</th>
								<th scope="col">
									{{ t('cloudink', 'Days') }}
								</th>
								<th scope="col">
									{{ t('cloudink', 'Average mood') }}
								</th>
								<th scope="col">
									{{ t('cloudink', 'Difference') }}
								</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="row in activities" :key="row.id">
								<th scope="row">
									<span aria-hidden="true">{{ row.icon }}</span> {{ row.name }}
								</th>
								<td>{{ row.days }}</td>
								<td>{{ row.average }}</td>
								<td>{{ row.difference }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</section>

			<section v-if="weather.length" class="stats__card">
				<h3 class="stats__subtitle">
					{{ t('cloudink', 'Weather') }}
				</h3>
				<p class="stats__hint">
					{{ t('cloudink', 'Average mood by weather, compared with all days that have weather. A kind of weather is listed once it has five days with a mood. Only days with a place have weather. That is a pattern, not proof of a cause.') }}
				</p>
				<div class="stats__scroll">
					<table class="stats__table">
						<thead>
							<tr>
								<th scope="col">
									{{ t('cloudink', 'Weather') }}
								</th>
								<th scope="col">
									{{ t('cloudink', 'Days') }}
								</th>
								<th scope="col">
									{{ t('cloudink', 'Average mood') }}
								</th>
								<th scope="col">
									{{ t('cloudink', 'Difference') }}
								</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="row in weather" :key="row.id">
								<th scope="row">
									<span aria-hidden="true">{{ row.symbol }}</span> {{ row.name }}
								</th>
								<td>{{ row.days }}</td>
								<td>{{ row.average }}</td>
								<td>{{ row.difference }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</section>

			<section v-if="words.good.length || words.hard.length" class="stats__card">
				<h3 class="stats__subtitle">
					{{ t('cloudink', 'Your words') }}
				</h3>
				<div class="stats__words">
					<div v-for="group in wordGroups" :key="group.id">
						<h4 class="stats__wordtitle">
							{{ group.title }}
						</h4>
						<p v-if="group.items.length === 0" class="stats__hint">
							{{ t('cloudink', 'No words yet.') }}
						</p>
						<div class="stats__chips">
							<button
								v-for="item in group.items"
								:key="item.word"
								type="button"
								class="lb-pill"
								:aria-expanded="open === `${group.id}:${item.word}`"
								@click="toggle(`${group.id}:${item.word}`)">
								{{ item.word }} <span class="stats__count">{{ item.count }}</span>
							</button>
						</div>
						<template v-for="item in group.items" :key="item.word">
							<ul v-if="open === `${group.id}:${item.word}`" class="stats__dates">
								<li v-for="date in item.dates" :key="date">
									<router-link :to="{ name: 'day', params: { date } }">
										{{ dateText(date) }}
									</router-link>
								</li>
							</ul>
						</template>
					</div>
				</div>
			</section>
		</template>
	</div>
</template>

<script>
import { getCanonicalLocale, getFirstDay, t } from '@nextcloud/l10n'
import MoodChart from '../components/MoodChart.vue'
import { fetchMoods } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { useSummaryStore } from '../stores/summary.js'
import { activityName } from '../utils/activities.js'
import { addDays, formatDate, todayIso } from '../utils/dates.js'
import { activityStats, daySeries, moodTotals, moodWords, periodSeries, weatherStats, weekdayDeviation } from '../utils/stats.js'

/** Height in pixels of the longest weekday bar */
const BAR = 56

// A Monday, to name the weekdays in the user's language
const SOME_MONDAY = '2024-01-01'

export default {
	name: 'StatisticsView',
	components: { MoodChart },

	data() {
		return {
			moods: [],
			state: 'loading',
			unit: 'day',
			chartWidth: 600,
			open: null,
		}
	},

	computed: {
		summary() {
			return useSummaryStore()
		},

		totals() {
			return moodTotals(this.moods)
		},

		tiles() {
			const percent = new Intl.NumberFormat(getCanonicalLocale(), { style: 'percent', maximumFractionDigits: 0 })
			return [
				{ label: t('cloudink', 'Good days'), value: percent.format(this.totals.goodShare) },
				{ label: t('cloudink', 'Average mood'), value: this.number(this.totals.average) },
				{ label: t('cloudink', 'Days with a mood'), value: this.totals.count },
				{ label: t('cloudink', 'Entries'), value: this.summary.total },
				{ label: t('cloudink', 'Days in a row'), value: this.summary.streak },
				{ label: t('cloudink', 'Longest streak'), value: this.summary.longest },
			]
		},

		units() {
			return [
				{ id: 'day', label: t('cloudink', 'Days') },
				{ id: 'week', label: t('cloudink', 'Weeks') },
				{ id: 'month', label: t('cloudink', 'Months') },
			]
		},

		// Fewer single days on a phone, so the dots stay apart
		dayCount() {
			return this.chartWidth < 500 ? 30 : 90
		},

		points() {
			const today = todayIso()
			if (this.unit === 'day') {
				return daySeries(this.moods, today, this.dayCount)
			}
			return periodSeries(this.moods, today, this.unit, this.unit === 'week' ? 26 : 24, getFirstDay())
		},

		rangeText() {
			if (this.unit === 'day') {
				return t('cloudink', 'The last {count} days', { count: this.dayCount })
			}
			return this.unit === 'week'
				? t('cloudink', 'Average per week, the last 26 weeks')
				: t('cloudink', 'Average per month, the last 24 months')
		},

		weekdays() {
			// Rounded as shown, so that "0" has no bar
			const fromMonday = weekdayDeviation(this.moods)
			// In the order of the user's week, which may start on Sunday
			const list = fromMonday.map((_, i) => fromMonday[(i + getFirstDay() + 6) % 7]).map((d) => ({
				...d,
				deviation: d.deviation === null ? null : Math.round(d.deviation * 10) / 10,
			}))
			// At least half a mood step as scale, so tiny differences stay small
			const max = Math.max(0.5, ...list.map((d) => Math.abs(d.deviation ?? 0)))
			const signed = new Intl.NumberFormat(getCanonicalLocale(), { maximumFractionDigits: 1, signDisplay: 'exceptZero' })
			return list.map((d) => {
				const date = addDays(SOME_MONDAY, d.weekday)
				const long = formatDate(date, { weekday: 'long' })
				const text = d.deviation === null ? '–' : signed.format(d.deviation)
				const count = `${t('cloudink', 'Days')} ${d.count}`
				return {
					...d,
					name: formatDate(date, { weekday: 'short' }),
					direction: d.deviation > 0 ? 'up' : d.deviation < 0 ? 'down' : 'none',
					size: (Math.abs(d.deviation ?? 0) / max) * BAR,
					text,
					title: `${long}: ${count}`,
					spoken: `${long}: ${text}, ${count}`,
				}
			})
		},

		activities() {
			const known = new Map(useSettingsStore().activities.map((a) => [a.id, a]))
			const signed = new Intl.NumberFormat(getCanonicalLocale(), { maximumFractionDigits: 1, signDisplay: 'exceptZero' })
			return activityStats(this.moods).filter((row) => known.has(row.id)).map((row) => ({
				id: row.id,
				icon: known.get(row.id).icon,
				name: activityName(known.get(row.id)),
				days: row.days,
				average: row.average === null ? '–' : this.number(row.average),
				difference: row.difference === null ? '–' : signed.format(row.difference),
			}))
		},

		weather() {
			if (!useSettingsStore().weather) {
				return []
			}
			const kinds = {
				sunny: { symbol: '☀️', name: t('cloudink', 'Sunny') },
				cloudy: { symbol: '☁️', name: t('cloudink', 'Cloudy') },
				rain: { symbol: '🌧️', name: t('cloudink', 'Rain') },
				snow: { symbol: '🌨️', name: t('cloudink', 'Snow') },
			}
			const signed = new Intl.NumberFormat(getCanonicalLocale(), { maximumFractionDigits: 1, signDisplay: 'exceptZero' })
			return weatherStats(this.moods).map((row) => ({
				...row,
				...kinds[row.id],
				average: this.number(row.average),
				difference: signed.format(row.difference),
			}))
		},

		words() {
			return moodWords(this.moods)
		},

		wordGroups() {
			return [
				{ id: 'good', title: t('cloudink', 'On good days'), items: this.words.good },
				{ id: 'hard', title: t('cloudink', 'On hard days'), items: this.words.hard },
			]
		},
	},

	mounted() {
		this.load()
	},

	methods: {
		async load() {
			this.state = 'loading'
			this.summary.refresh()
			try {
				this.moods = await fetchMoods()
				this.state = 'done'
			} catch (e) {
				console.error('Cloudink: could not load statistics', e)
				this.state = 'error'
			}
		},

		number(value) {
			return new Intl.NumberFormat(getCanonicalLocale(), { maximumFractionDigits: 1 }).format(value)
		},

		dateText(date) {
			return formatDate(date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
		},

		toggle(key) {
			this.open = this.open === key ? null : key
		},
	},
}
</script>

<style scoped lang="scss">
.stats {
	max-width: 860px;
	margin: 0 auto;
	padding: 32px 40px 48px;
}

.stats__header {
	// room for the navigation toggle button on narrow screens
	padding-inline-start: 44px;
}

.stats__title {
	margin: 0 0 18px;
	font-size: 26px;
	font-weight: 700;
	color: var(--j-text);
}

.stats__note {
	color: var(--j-text-soft);
}

.stats__tiles {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(118px, 1fr));
	gap: 10px;
	margin: 0 0 14px;
	padding: 0;
	list-style: none;
}

.stats__tile,
.stats__card {
	border-radius: var(--j-radius);
	background: var(--j-surface);
	box-shadow: 0 1px 0 var(--j-border);
}

.stats__tile {
	display: flex;
	flex-direction: column;
	padding: 12px 16px;
}

.stats__value {
	font-size: 28px;
	font-weight: 700;
	line-height: 1.2;
	color: var(--j-text);
}

.stats__label {
	font-size: 13px;
	color: var(--j-text-soft);
}

.stats__card {
	margin: 0 0 14px;
	padding: 16px 20px;
}

.stats__cardhead {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.stats__subtitle {
	margin: 0;
	font-size: 16px;
	font-weight: 700;
	color: var(--j-question);
}

.stats__hint {
	margin: 4px 0 12px;
	font-size: 13px;
	color: var(--j-text-soft);
}

.stats__units {
	display: flex;
	gap: 6px;
}

.stats__unit {
	min-height: 30px;
	padding: 2px 14px;
	font-size: 13px;
}

.cloudink .stats__unit.stats__unit--active {
	background-color: var(--j-highlight);
	color: var(--j-highlight-text);
	font-weight: 700;
}

.stats__week {
	display: grid;
	grid-template-columns: repeat(7, minmax(0, 1fr));
	margin: 0;
	padding: 0;
	list-style: none;
}

.stats__day {
	display: flex;
	flex-direction: column;
	text-align: center;
	font-size: 13px;
}

.stats__above,
.stats__below {
	display: flex;
	flex-direction: column;
	align-items: center;
	height: 80px;
}

// The zero line: one line across all days
.stats__above {
	justify-content: flex-end;
	border-bottom: 1px solid var(--j-border);
}

.stats__bar {
	width: 70%;
	max-width: 36px;
	min-height: 2px;
	flex: none;

	&--up {
		border-radius: 6px 6px 0 0;
		background: var(--j-better);
	}

	&--down {
		border-radius: 0 0 6px 6px;
		background: var(--j-worse);
	}
}

.stats__dev {
	padding: 2px 0;
	font-variant-numeric: tabular-nums;
	color: var(--j-text-soft);
}

.stats__dayname {
	padding-top: 4px;
	color: var(--j-text);
}

.stats__table {
	width: 100%;
	border-collapse: collapse;
	font-size: 14px;
	font-variant-numeric: tabular-nums;

	th,
	td {
		padding: 4px 8px 4px 0;
		text-align: end;
		font-weight: 400;
	}

	th:first-child {
		text-align: start;
	}

	thead th {
		font-size: 13px;
		font-weight: 700;
		color: var(--j-text-soft);
	}
}

.stats__words {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
	gap: 20px;
	margin-top: 10px;
}

.stats__wordtitle {
	margin: 0 0 8px;
	font-size: 14px;
	font-weight: 700;
}

.stats__chips {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.stats__count {
	font-size: 12px;
}

.stats__dates {
	margin: 10px 0 0;
	padding: 0;
	list-style: none;
	font-size: 14px;

	a {
		display: block;
		padding: 3px 0;
		text-decoration: underline;
	}
}

@container (max-width: 900px) {
	.stats {
		padding: 20px 16px 40px;
	}
}

// Longer words or bigger text scroll the table alone, never the page
.stats__scroll {
	overflow-x: auto;
}

@container (max-width: 420px) {
	.stats__table {
		font-size: 13px;
		hyphens: auto;

		th,
		td {
			padding-inline-end: 4px;
		}

		// Nextcloud keeps table cells on one line; here the words have to wrap
		th {
			white-space: normal;
		}

		thead th {
			font-size: 12px;
		}
	}
}
</style>
