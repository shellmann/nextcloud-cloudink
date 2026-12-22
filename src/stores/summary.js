import { defineStore } from 'pinia'
import { fetchSummary } from '../api.js'
import { todayIso } from '../utils/dates.js'

export const useSummaryStore = defineStore('summary', {
	state: () => ({
		streak: 0,
		longest: 0,
		total: 0,
		// 'YYYY-MM' with entries
		months: [],
	}),
	actions: {
		async refresh() {
			try {
				const data = await fetchSummary(todayIso())
				this.streak = data.streak
				this.longest = data.longest
				this.total = data.total
				this.months = data.months
			} catch (e) {
				// The streak is a nicety; never bother the user about it
				console.error('Cloudink: could not load summary', e)
			}
		},
	},
})
