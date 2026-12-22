<template>
	<!-- In the app itself, so that the panel has its colours -->
	<NcPopover
		v-model:shown="open"
		container=".cloudink"
		popupRole="dialog"
		@afterShow="focusYear">
		<template #trigger="{ attrs }">
			<button type="button" class="picker__trigger" v-bind="attrs">
				{{ label }}
				<ChevronDown :size="20" />
			</button>
		</template>
		<!-- The popover focuses the first it can tab to: the panel, not a year that
		would flash up until the focus is on the chosen one -->
		<div
			ref="panel"
			class="picker"
			role="dialog"
			:aria-label="t('cloudink', 'Jump to a month')"
			:tabindex="settled ? -1 : 0">
			<div class="picker__years" role="group" :aria-label="t('cloudink', 'Year')">
				<button
					v-for="y in years"
					:key="y"
					type="button"
					class="picker__button"
					:aria-pressed="y === year"
					@click="year = y">
					{{ y }}
				</button>
			</div>
			<div class="picker__months" role="group" :aria-label="t('cloudink', 'Month')">
				<button
					v-for="month in choices"
					:key="month.value"
					type="button"
					class="picker__button"
					:aria-current="month.value === modelValue ? 'date' : undefined"
					:aria-label="month.title"
					:disabled="month.value > current"
					@click="pick(month.value)">
					{{ month.short }}
					<span v-if="month.written" class="picker__dot" aria-hidden="true" />
				</button>
			</div>
		</div>
	</NcPopover>
</template>

<script>
import NcPopover from '@nextcloud/vue/components/NcPopover'
import ChevronDown from 'vue-material-design-icons/ChevronDown.vue'
import { useSummaryStore } from '../stores/summary.js'
import { formatDate, todayIso } from '../utils/dates.js'

/** So many years are offered even to a young journal, for days written down later */
const AT_LEAST_YEARS = 5

export default {
	name: 'MonthPicker',
	components: { ChevronDown, NcPopover },

	props: {
		// The month on the screen, 'YYYY-MM'
		modelValue: {
			type: String,
			required: true,
		},

		// What the button says
		label: {
			type: String,
			required: true,
		},
	},

	emits: ['update:modelValue'],

	data() {
		// settled: the focus has arrived, the panel is no stop any more
		return { open: false, settled: false, year: Number(this.modelValue.slice(0, 4)) }
	},

	computed: {
		current() {
			return todayIso().slice(0, 7)
		},

		// Months with entries
		written() {
			return new Set(useSummaryStore().months)
		},

		years() {
			const now = Number(this.current.slice(0, 4))
			const shown = Number(this.modelValue.slice(0, 4))
			const known = [...this.written].map((month) => Number(month.slice(0, 4)))
			const from = Math.min(now - AT_LEAST_YEARS + 1, shown, ...known)
			const to = Math.max(now, shown)
			return Array.from({ length: to - from + 1 }, (_, i) => from + i)
		},

		choices() {
			return Array.from({ length: 12 }, (_, i) => {
				const value = `${this.year}-${String(i + 1).padStart(2, '0')}`
				return {
					value,
					short: formatDate(`${value}-01`, { month: 'short' }),
					title: formatDate(`${value}-01`, { month: 'long', year: 'numeric' }),
					written: this.written.has(value),
				}
			})
		},
	},

	watch: {
		// Always open on the year on the screen
		open(open) {
			this.year = Number(this.modelValue.slice(0, 4))
			this.settled = false
			// The pages with this picker do not load which months have entries
			if (open) {
				useSummaryStore().refresh()
			}
		},
	},

	methods: {
		focusYear() {
			this.$refs.panel?.querySelector('[aria-pressed="true"]')?.focus()
			this.settled = true
		},

		pick(month) {
			this.open = false
			this.$emit('update:modelValue', month)
		},
	},
}
</script>

<style scoped lang="scss">
.picker__trigger {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-height: 40px;
	margin: 0;
	padding: 2px 16px;
	border: none;
	border-radius: 999px;
	background: transparent;
	color: var(--j-text);
	font: inherit;
	cursor: pointer;

	&:hover {
		background: var(--j-surface-soft);
	}
}

.picker {
	width: min(320px, calc(100vw - 32px));
	padding: 12px;
	background: var(--j-surface);
	color: var(--j-text);

	// Only holds the focus while the panel opens
	&:focus {
		outline: none;
		box-shadow: none;
	}
}

// Narrow, so that the usual five years fit in one line
.picker__years .picker__button {
	padding-inline: 6px;
}

.picker__years {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
	max-height: 132px;
	margin-bottom: 10px;
	padding-bottom: 10px;
	overflow-y: auto;
	border-bottom: 1px solid var(--j-border);
}

.picker__months {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 4px;
}

.picker__button {
	position: relative;
	min-height: 40px;
	margin: 0;
	padding: 4px 10px;
	border: none;
	border-radius: 999px;
	background: transparent;
	color: var(--j-text);
	font-weight: 700;
	cursor: pointer;

	&:hover:not(:disabled, [aria-pressed='true'], [aria-current]) {
		background: var(--j-surface-soft);
	}

	&:disabled {
		color: var(--j-text-faint);
		opacity: 0.5;
		cursor: default;
	}

	// Also with the focus, which Nextcloud would otherwise paint over
	&[aria-pressed='true'],
	&[aria-current='date'],
	&[aria-pressed='true']:focus:not(:disabled),
	&[aria-current='date']:focus:not(:disabled) {
		background: var(--j-accent);
		color: var(--j-surface);
	}
}

// Months with entries
.picker__dot {
	position: absolute;
	bottom: 4px;
	left: 50%;
	width: 5px;
	height: 5px;
	margin-left: -2.5px;
	border-radius: 50%;
	background: var(--j-accent);

	[aria-current='date'] & {
		background: var(--j-surface);
	}
}
</style>
