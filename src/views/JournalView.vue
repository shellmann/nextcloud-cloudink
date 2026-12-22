<template>
	<div class="journal">
		<header class="journal__header">
			<h2 class="journal__title hidden-visually">
				{{ t('cloudink', 'Journal') }}
			</h2>
		</header>

		<div class="journal__jump">
			<MonthPicker :modelValue="jumped ?? current" :label="jumpLabel" @update:modelValue="jump" />
			<button
				v-if="jumped"
				type="button"
				class="lb-pill"
				@click="jump(current)">
				{{ t('cloudink', 'Back to the newest days') }}
			</button>
		</div>

		<p v-if="memoriesFailed" class="journal__note" role="status">
			{{ t('cloudink', 'Memories did not answer, so photos come from your photo folder.') }}
		</p>

		<p v-if="state === 'done' && days.length === 0" class="journal__note">
			{{ jumped
				? t('cloudink', 'There are no days this far back.')
				: t('cloudink', 'Your days will gather here. The first one is waiting on the Today page.') }}
		</p>

		<section v-for="month in months" :key="month.month" class="journal__month">
			<h3 class="journal__monthname">
				{{ month.title }}
			</h3>
			<ul class="journal__list">
				<li v-for="day in month.days" :key="day.date">
					<DayRow :day="day" />
				</li>
			</ul>
		</section>

		<p v-if="state === 'loading'" class="journal__note" role="status">
			{{ t('cloudink', 'Loading …') }}
		</p>
		<p v-else-if="state === 'error'" class="journal__note" role="alert">
			{{ t('cloudink', 'The journal could not be loaded.') }}
			<button type="button" class="lb-pill" @click="load">
				{{ t('cloudink', 'Try again') }}
			</button>
		</p>
		<p v-else-if="next" class="journal__note">
			<button type="button" class="lb-pill" @click="load">
				{{ t('cloudink', 'Show older days') }}
			</button>
		</p>
	</div>
</template>

<script>
import { t } from '@nextcloud/l10n'
import DayRow from '../components/DayRow.vue'
import MonthPicker from '../components/MonthPicker.vue'
import { useSettingsStore } from '../stores/settings.js'
import { formatDate, todayIso } from '../utils/dates.js'
import { byMonth, isMonth, monthAfter } from '../utils/journal.js'
import { journalPages } from '../utils/photos.js'

export default {
	name: 'JournalView',
	components: { DayRow, MonthPicker },

	data() {
		// The address keeps the month jumped to, for the way back from a day
		const jumped = isMonth(this.$route.query.month) ? this.$route.query.month : null
		return {
			memoriesFailed: false,
			jumped,
			days: [],
			// Only days before this one are still to be loaded; null: from the newest
			next: jumped ? monthAfter(jumped) : null,
			// 'loading', 'done' or 'error'
			state: 'loading',
		}
	},

	computed: {
		months() {
			return byMonth(this.days)
		},

		current() {
			return todayIso().slice(0, 7)
		},

		jumpLabel() {
			return this.jumped
				? formatDate(`${this.jumped}-01`, { month: 'long', year: 'numeric' })
				: t('cloudink', 'Jump to a month')
		},
	},

	created() {
		const settings = useSettingsStore()
		this.fetchPage = journalPages(settings.memories && settings.memoriesAvailable)
		this.load()
	},

	methods: {
		/** @param {string} month 'YYYY-MM'; the current one leads back to the newest days */
		jump(month) {
			this.jumped = month === this.current ? null : month
			this.$router.replace({ query: this.jumped ? { month } : {} })
			this.days = []
			this.memoriesFailed = false
			this.next = this.jumped ? monthAfter(month) : null
			this.load()
		},

		async load() {
			this.state = 'loading'
			// An answer to what was asked before a jump is not wanted any more
			const request = this.requests = (this.requests ?? 0) + 1
			try {
				const page = await this.fetchPage({ before: this.next ?? '' })
				if (request !== this.requests) {
					return
				}
				this.days.push(...page.days)
				this.memoriesFailed ||= Boolean(page.failed)
				this.next = page.next
				this.state = 'done'
			} catch (e) {
				console.error('Cloudink: could not load the journal', e)
				if (request === this.requests) {
					this.state = 'error'
				}
			}
		},
	},
}
</script>

<style scoped lang="scss">
.journal {
	max-width: 720px;
	margin: 0 auto;
	padding: 18px 24px 48px;
}

.journal__jump {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	align-items: center;
	gap: 10px;
	font-weight: 700;
}

.journal__monthname {
	margin: 18px 0 10px;
	font-size: 18px;
	font-weight: 700;
	color: var(--j-text);
}

.journal__list {
	margin: 0;
	padding: 0;
	overflow: hidden;
	border-radius: var(--j-radius);
	background: var(--j-surface);
	list-style: none;

	li + li {
		border-top: 1px solid var(--j-border);
	}
}

.journal__note {
	margin-top: 18px;
	text-align: center;
	color: var(--j-text-soft);
}
</style>
