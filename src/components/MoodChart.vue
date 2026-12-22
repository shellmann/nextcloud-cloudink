<template>
	<figure ref="box" class="chart">
		<div v-if="showAverage" class="chart__legend" aria-hidden="true">
			<span class="chart__key chart__key--dot">{{ t('cloudink', 'Single day') }}</span>
			<span class="chart__key chart__key--line">{{ t('cloudink', '7-day average') }}</span>
		</div>

		<p id="cloudink-chart-keys" class="hidden-visually">
			{{ t('cloudink', 'Use the left and right arrow keys to read individual points.') }}
		</p>

		<div class="chart__plot">
			<svg
				:width="width"
				:height="HEIGHT"
				role="img"
				tabindex="0"
				:aria-label="label"
				aria-describedby="cloudink-chart-keys"
				@pointermove="onPointer"
				@pointerleave="active = null"
				@keydown.left.prevent="step(-1)"
				@keydown.right.prevent="step(1)"
				@blur="active = null">
				<g v-for="level in 5" :key="level">
					<line
						class="chart__grid"
						:x1="LEFT"
						:x2="width - RIGHT"
						:y1="y(level)"
						:y2="y(level)" />
					<text
						v-if="level % 2 === 1"
						class="chart__tick"
						:x="LEFT - 8"
						:y="y(level) + 4"
						text-anchor="end">{{ moodLabel(level) }}</text>
				</g>
				<text
					v-for="tick in ticks"
					:key="tick.index"
					class="chart__tick"
					:x="x(tick.index)"
					:y="HEIGHT - 6"
					:text-anchor="tick.anchor">{{ tick.text }}</text>

				<line
					v-if="activePoint"
					class="chart__cross"
					:x1="x(active)"
					:x2="x(active)"
					:y1="TOP"
					:y2="HEIGHT - BOTTOM" />

				<template v-if="showAverage">
					<template v-for="(p, i) in points" :key="p.date">
						<circle
							v-if="p.value"
							class="chart__day"
							:cx="x(i)"
							:cy="y(p.value)"
							r="4" />
					</template>
				</template>
				<path class="chart__line" :d="path" />
				<template v-if="!showAverage">
					<template v-for="(p, i) in points" :key="p.date">
						<circle
							v-if="p.value"
							class="chart__mark"
							:cx="x(i)"
							:cy="y(p.value)"
							r="4.5" />
					</template>
				</template>
			</svg>

			<div
				v-if="activePoint"
				class="chart__tip"
				:class="{ 'chart__tip--end': x(active) > width / 2 }"
				:style="{ left: `${x(active)}px` }"
				aria-live="polite">
				<strong>{{ pointText(activePoint) }}</strong>
				<span v-for="row in rows(activePoint)" :key="row">{{ row }}</span>
			</div>
		</div>

		<details class="chart__table">
			<summary>{{ t('cloudink', 'Show as table') }}</summary>
			<table>
				<thead>
					<tr>
						<th scope="col">
							{{ t('cloudink', 'Date') }}
						</th>
						<th scope="col">
							{{ t('cloudink', 'Mood (1 to 5)') }}
						</th>
						<th v-if="showAverage" scope="col">
							{{ t('cloudink', '7-day average') }}
						</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="p in tableRows" :key="p.date">
						<th scope="row">
							{{ pointText(p) }}
						</th>
						<td>{{ cell(p.value) }}</td>
						<td v-if="showAverage">
							{{ cell(p.average) }}
						</td>
					</tr>
				</tbody>
			</table>
		</details>
	</figure>
</template>

<script>
import { getCanonicalLocale, t } from '@nextcloud/l10n'
import { formatDate } from '../utils/dates.js'
import { moodByValue } from '../utils/mood.js'

const HEIGHT = 250
const LEFT = 72
const RIGHT = 14
const TOP = 12
const BOTTOM = 26

export default {
	name: 'MoodChart',

	props: {
		// [{ date, value: number|null, average?: number|null, count?: number }]
		points: {
			type: Array,
			required: true,
		},

		// 'day', 'week' or 'month'
		unit: {
			type: String,
			required: true,
		},

		label: {
			type: String,
			required: true,
		},
	},

	emits: ['resize'],

	data() {
		return { HEIGHT, LEFT, RIGHT, TOP, BOTTOM, width: 600, active: null }
	},

	computed: {
		showAverage() {
			return this.unit === 'day'
		},

		// In the day view the line is the average, otherwise the values themselves
		path() {
			let d = ''
			let pen = 'M'
			this.points.forEach((p, i) => {
				const value = this.showAverage ? p.average : p.value
				if (value === null) {
					pen = 'M'
					return
				}
				d += `${pen}${this.x(i)},${this.y(value)}`
				pen = 'L'
			})
			return d
		},

		ticks() {
			const last = this.points.length - 1
			const count = this.width < 420 ? 3 : 5
			return Array.from({ length: count }, (_, k) => {
				const index = Math.round((last * k) / (count - 1))
				const options = this.unit === 'month'
					? { month: 'short', year: '2-digit' }
					: { day: 'numeric', month: 'short' }
				let anchor = 'middle'
				if (k === 0) {
					anchor = 'start'
				} else if (k === count - 1) {
					anchor = 'end'
				}
				return { index, anchor, text: formatDate(this.points[index].date, options) }
			})
		},

		activePoint() {
			return this.active === null ? null : this.points[this.active] ?? null
		},

		// Every day the chart draws something for, newest first
		tableRows() {
			return this.points
				.filter((p) => p.value !== null || (this.showAverage && p.average !== null))
				.reverse()
		},
	},

	watch: {
		points() {
			this.active = null
		},
	},

	mounted() {
		this.observer = new ResizeObserver(([entry]) => {
			this.width = Math.max(240, Math.floor(entry.contentRect.width))
			this.$emit('resize', this.width)
		})
		this.observer.observe(this.$refs.box)
	},

	beforeUnmount() {
		this.observer.disconnect()
	},

	methods: {
		x(index) {
			const span = this.width - LEFT - RIGHT
			return this.points.length < 2 ? LEFT + span / 2 : LEFT + (span * index) / (this.points.length - 1)
		},

		y(value) {
			return TOP + ((5 - value) / 4) * (HEIGHT - TOP - BOTTOM)
		},

		// The nearest day, so nobody has to hit a small dot
		onPointer(event) {
			const at = event.clientX - event.currentTarget.getBoundingClientRect().left
			const span = this.width - LEFT - RIGHT
			const index = Math.round(((at - LEFT) / span) * (this.points.length - 1))
			this.active = Math.min(this.points.length - 1, Math.max(0, index))
		},

		step(by) {
			const from = this.active ?? this.points.length
			this.active = Math.min(this.points.length - 1, Math.max(0, from + by))
		},

		moodLabel(value) {
			return moodByValue(value)?.label() ?? ''
		},

		cell(value) {
			return value === null || value === undefined ? '–' : this.number(value)
		},

		number(value) {
			return new Intl.NumberFormat(getCanonicalLocale(), { maximumFractionDigits: 1 }).format(value)
		},

		pointText(point) {
			if (this.unit === 'month') {
				return formatDate(point.date, { month: 'long', year: 'numeric' })
			}
			const date = formatDate(point.date, { day: 'numeric', month: 'short', year: 'numeric' })
			return this.unit === 'week' ? t('cloudink', 'Week of {date}', { date }) : date
		},

		rows(point) {
			if (this.showAverage) {
				return [
					point.value ? this.moodLabel(point.value) : t('cloudink', 'No mood'),
					...(point.average ? [`${t('cloudink', '7-day average')}: ${this.number(point.average)}`] : []),
				]
			}
			return point.value
				? [`${t('cloudink', 'Average')}: ${this.number(point.value)}`, `${t('cloudink', 'Days')}: ${point.count}`]
				: [t('cloudink', 'No mood')]
		},
	},
}
</script>

<style scoped lang="scss">
.chart {
	margin: 0;
	min-width: 0;
}

.chart__legend {
	display: flex;
	flex-wrap: wrap;
	gap: 16px;
	margin-bottom: 8px;
	font-size: 13px;
	color: var(--j-text-soft);
}

.chart__key {
	display: inline-flex;
	align-items: center;
	gap: 6px;

	&::before {
		content: '';
		display: inline-block;
	}

	&--dot::before {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--j-text-soft);
	}

	&--line::before {
		width: 18px;
		height: 2px;
		background: var(--j-chart-up);
	}
}

.chart__plot {
	position: relative;

	svg {
		display: block;
		max-width: 100%;
		touch-action: pan-y;

		&:focus-visible {
			outline: 2px solid var(--j-focus);
			outline-offset: 2px;
		}
	}
}

.chart__grid {
	stroke: var(--j-border);
	stroke-width: 1;
}

.chart__cross {
	stroke: var(--j-text-soft);
	stroke-width: 1;
}

.chart__tick {
	fill: var(--j-text-soft);
	font-size: 12px;
}

.chart__day {
	fill: var(--j-text-soft);
	fill-opacity: 0.5;
}

.chart__line {
	fill: none;
	stroke: var(--j-chart-up);
	stroke-width: 2;
	stroke-linejoin: round;
	stroke-linecap: round;
}

.chart__mark {
	fill: var(--j-chart-up);
	stroke: var(--j-surface);
	stroke-width: 2;
}

.chart__tip {
	position: absolute;
	top: 0;
	display: flex;
	flex-direction: column;
	margin-inline-start: 10px;
	padding: 8px 12px;
	border: 1px solid var(--j-border);
	border-radius: 10px;
	background: var(--j-surface);
	color: var(--j-text);
	font-size: 13px;
	white-space: nowrap;
	pointer-events: none;

	&--end {
		transform: translateX(calc(-100% - 20px));
	}
}

.chart__table {
	margin-top: 8px;
	font-size: 13px;
	color: var(--j-text-soft);
	// On narrow screens the table scrolls alone, never the page
	overflow-x: auto;

	summary {
		cursor: pointer;
	}

	table {
		margin-top: 8px;
		border-collapse: collapse;
	}

	th,
	td {
		padding: 3px 16px 3px 0;
		text-align: start;
		font-weight: 400;
	}

	thead th {
		font-weight: 700;
	}

	td {
		font-variant-numeric: tabular-nums;
	}
}

@container (max-width: 420px) {
	.chart__table th,
	.chart__table td {
		padding-inline-end: 8px;
	}

	// Nextcloud keeps table cells on one line; here the headings have to wrap
	.chart__table th {
		white-space: normal;
	}
}
</style>
