import { loadState } from '@nextcloud/initial-state'
import { defineStore } from 'pinia'
import { markWhatsNewSeen } from '../api.js'
import { unseenNotes } from '../utils/releaseNotes.js'

// Nextcloud's own welcome dialog opens over the page once its script has loaded.
// One dialog on top of another is one too many: ours waits for the next visit
const nextcloudWelcomes = () => document.querySelector('script[src*="firstrunwizard-activate"]') !== null

/** "What's new" after an update */
export const useWhatsNewStore = defineStore('whatsNew', {
	// Kept here: a lock takes the dialog away, and once closed it stays closed
	state: () => ({
		current: '',
		lastSeen: '',
		...loadState('cloudink', 'whatsNew', {}),
		waiting: nextcloudWelcomes(),
	}),

	getters: {
		notes: (state) => state.waiting ? [] : unseenNotes(state.lastSeen, state.current),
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
