<template>
	<nav class="week" :aria-label="t('cloudink', 'Change day')">
		<button
			type="button"
			class="lb-icon-button week__arrow"
			:aria-label="t('cloudink', 'Previous week')"
			@click="$emit('go', before)">
			<ChevronLeft :size="22" />
		</button>
		<ol class="week__days">
			<li v-for="day in days" :key="day.date">
				<button
					type="button"
					class="week__day"
					:class="{
						'week__day--shown': day.date === date,
						'week__day--today': day.date === today,
					}"
					:disabled="day.date > today"
					:aria-current="day.date === date ? 'date' : undefined"
					:aria-label="day.label"
					@click="$emit('go', day.date)">
					<span class="week__name" aria-hidden="true">{{ day.name }}</span>
					<span
						class="week__dot"
						:class="day.filled && (day.mood ? `week__dot--mood-${day.mood}` : 'week__dot--written')"
						aria-hidden="true">{{ Number(day.date.slice(8)) }}</span>
				</button>
			</li>
		</ol>
		<button
			type="button"
			class="lb-icon-button week__arrow"
			:aria-label="t('cloudink', 'Next week')"
			:disabled="!after"
			@click="$emit('go', after)">
			<ChevronRight :size="22" />
		</button>
	</nav>
</template>

<script>
import { getDayNamesMin, getFirstDay, t } from '@nextcloud/l10n'
import ChevronLeft from 'vue-material-design-icons/ChevronLeft.vue'
import ChevronRight from 'vue-material-design-icons/ChevronRight.vue'
import { fetchRange } from '../api.js'
import { addDays, formatDate, fromIso, weekOf } from '../utils/dates.js'
import { moodByValue } from '../utils/mood.js'

export default {
	name: 'WeekStrip',
	components: { ChevronLeft, ChevronRight },

	props: {
		// The day that is open
		date: {
			type: String,
			required: true,
		},

		today: {
			type: String,
			required: true,
		},

		// What the open day has right now, before it is saved
		filled: {
			type: Boolean,
			default: false,
		},

		mood: {
			type: Number,
			default: null,
		},
	},

	emits: ['go'],

	data() {
		return { entries: {} }
	},

	computed: {
		dates() {
			return weekOf(this.date, getFirstDay())
		},

		weekStart() {
			return this.dates[0]
		},

		days() {
			const names = getDayNamesMin()
			return this.dates.map((date) => {
				const open = date === this.date
				const entry = this.entries[date]
				const filled = open ? this.filled : Boolean(entry)
				const mood = open ? this.mood : entry?.mood
				// Begins with what is written on the button, for voice control
				const name = names[fromIso(date).getDay()]
				const label = [`${name} ${Number(date.slice(8))}`, formatDate(date)]
				if (filled) {
					label.push(mood ? moodByValue(mood).label() : t('cloudink', 'Entry written'))
				}
				return { date, filled, mood, name, label: label.join(', ') }
			})
		},

		before() {
			return addDays(this.date, -7)
		},

		// A week later, but never past today
		after() {
			if (this.dates.includes(this.today)) {
				return null
			}
			const next = addDays(this.date, 7)
			return next > this.today ? this.today : next
		},
	},

	watch: {
		weekStart: {
			immediate: true,
			handler() {
				this.load()
			},
		},

		// What was written on the day just left shows up as well
		date() {
			this.load()
		},
	},

	methods: {
		async load() {
			const [from] = this.dates
			try {
				const list = await fetchRange(from, this.dates[6])
				if (from === this.dates[0]) {
					this.entries = Object.fromEntries(list.map((entry) => [entry.date, entry]))
				}
			} catch (e) {
				// The dots are a nicety; the days can be chosen without them
				console.error('Cloudink: could not load the week', e)
			}
		},
	},
}
</script>

<style scoped lang="scss">
.week {
	display: flex;
	align-items: center;
	gap: 2px;
	margin: 14px 0 18px;
}

.week__days {
	display: grid;
	flex: 1;
	grid-template-columns: repeat(7, minmax(0, 1fr));
	margin: 0;
	padding: 0;
	list-style: none;
}

.cloudink .week__arrow {
	flex: none;
	width: 34px;

	&:disabled {
		visibility: hidden;
	}
}

.cloudink .week__day {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4px;
	width: 100%;
	height: auto;
	margin: 0;
	padding: 4px 0;
	border: none;
	border-radius: 14px;
	background: transparent;
	box-shadow: none;
	color: var(--j-text-soft);
	font: inherit;
	font-size: 12px;
	cursor: pointer;

	&:hover:not(:disabled) {
		background: var(--j-surface-soft);
	}

	&:disabled {
		opacity: 0.4;
		cursor: default;
	}

	&--shown {
		background: var(--j-surface);
		color: var(--j-text);
		font-weight: 700;
	}
}

.week__dot {
	position: relative;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 30px;
	height: 30px;
	// room for the mood below the circle
	margin-bottom: 6px;
	border: 2px solid transparent;
	border-radius: 50%;
	font-size: 13px;
	font-weight: 700;

	&--written,
	&--mood-1,
	&--mood-2,
	&--mood-3,
	&--mood-4,
	&--mood-5 {
		background: var(--j-surface-soft);
		color: var(--j-text);
	}

	// A small dot says how the day was; the label says it in words
	@for $i from 1 through 5 {
		&--mood-#{$i}::after {
			content: '';
			position: absolute;
			bottom: -10px;
			width: 6px;
			height: 6px;
			border-radius: 50%;
			background: var(--j-mood-#{$i}-bg);
		}
	}
}

.week__day--today .week__dot {
	border-color: var(--j-accent);
}
</style>
