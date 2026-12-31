import { loadState } from '@nextcloud/initial-state'
import { defineStore } from 'pinia'
import { markWhatsNewSeen } from '../api.js'
import { unseenNotes } from '../utils/releaseNotes.js'

/** "What's new" after an update */
export const useWhatsNewStore = defineStore('whatsNew', {
	// Kept here: a lock takes the dialog away, and once closed it stays closed
	state: () => ({ current: '', lastSeen: '', ...loadState('cloudink', 'whatsNew', {}) }),

	getters: {
		notes: (state) => unseenNotes(state.lastSeen, state.current),
	},

	actions: {
		async close() {
			this.lastSeen = this.current
			try {
				await markWhatsNewSeen(this.current)
			} catch (e) {
				// It then opens once more next time
				console.error('Cloudink: could not remember that the news were read', e)
			}
		},
	},
})
