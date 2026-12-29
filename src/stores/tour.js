import { loadState } from '@nextcloud/initial-state'
import { defineStore } from 'pinia'
import { markTourSeen } from '../api.js'

/** The welcome tour: opens by itself for somebody new, and on request */
export const useTourStore = defineStore('tour', {
	// The step and where it was started outlive the component: a lock takes it away
	state: () => ({ open: loadState('cloudink', 'tour', false), step: 0, origin: null }),

	actions: {
		show() {
			this.open = true
		},

		async close() {
			this.open = false
			this.step = 0
			this.origin = null
			try {
				await markTourSeen()
			} catch (e) {
				// It then opens once more next time
				console.error('Cloudink: could not remember that the tour was seen', e)
			}
		},
	},
})
