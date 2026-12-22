import { loadState } from '@nextcloud/initial-state'
import { defineStore } from 'pinia'
import { saveSettings } from '../api.js'
import { mergeList } from '../utils/lists.js'

const DEFAULTS = {
	reminder: false,
	reminderTime: '20:00',
	mood: true,
	statistics: true,
	anniversary: '09-27',
	photoFolder: '',
	attachmentFolder: 'Cloudink',
	formerAttachmentFolders: [],
	activities: [],
	templates: [],
	askActivities: true,
	events: true,
	movies: true,
	memories: true,
	movieDbAvailable: false,
	calendarAvailable: false,
	memoriesAvailable: false,
	places: false,
	weather: false,
	map: false,
}

/** Saved as changes to what the server has, not as a whole */
const LISTS = ['activities', 'templates']

export const useSettingsStore = defineStore('settings', {
	state: () => {
		const loaded = { ...DEFAULTS, ...loadState('cloudink', 'settings', DEFAULTS) }
		return {
			...loaded,
			// What the server has, as far as this page knows
			server: { ...loaded },
			// Settings whose last change did not reach it
			failed: [],
			// key -> how often it was changed here
			changes: {},
			// 'idle', 'saved' or 'error'
			saveState: 'idle',
			queue: Promise.resolve(),
		}
	},

	actions: {
		/**
		 * Apply a change right away and send it to the server. A switch that
		 * could not be saved goes back, so it never shows what is not so; other
		 * values stay, to be tried again, and the error stays with them.
		 *
		 * @param {object} change settings to change
		 * @return {Promise<void>}
		 */
		update(change) {
			// As on the server: weather and map go off with the places
			if (change.places === false) {
				change = { ...change, weather: false, map: false }
			}
			const keys = Object.keys(change)
			keys.forEach((key) => {
				this.changes[key] = (this.changes[key] ?? 0) + 1
			})
			const mine = { ...this.changes }
			Object.assign(this, change)
			this.saveState = 'idle'
			// One after the other, so an older request never wins
			this.queue = this.queue.then(async () => {
				// A list is sent as it is by now: an import may have added to it
				const payload = Object.fromEntries(keys.map((key) => [key, Array.isArray(change[key]) ? this[key] : change[key]]))
				const lists = keys.filter((key) => LISTS.includes(key))
				// What the lists were before the change
				const base = Object.fromEntries(lists.map((key) => [key, this.server[key]]))
				try {
					const saved = await saveSettings(lists.length ? { ...payload, base } : payload)
					for (const key of keys) {
						// The server's list may hold more, added by another tab or
						// device. A later change here started from what was sent.
						if (LISTS.includes(key) && this.changes[key] === mine[key]) {
							this[key] = saved?.[key] ?? payload[key]
							this.server[key] = this[key]
						} else {
							this.server[key] = payload[key]
						}
					}
					this.failed = this.failed.filter((key) => !keys.includes(key))
				} catch (e) {
					console.error('Cloudink: could not save settings', e)
					// A later change of the same setting decides for itself
					const last = keys.filter((key) => this.changes[key] === mine[key])
					for (const key of last.filter((k) => typeof change[k] === 'boolean')) {
						this[key] = this.server[key]
					}
					this.failed = [...new Set([...this.failed, ...last])]
				}
				this.saveState = this.failed.length ? 'error' : 'saved'
			})
			return this.queue
		},

		/**
		 * Run a request that changes settings on the server itself, e.g. an
		 * import: after the changes under way and before any later one, so that
		 * neither writes over the other.
		 *
		 * @param {() => Promise<{settings: object}>} request its answer has the
		 * settings as they are afterwards
		 * @return {Promise<object>} the answer
		 */
		runOnServer(request) {
			const done = this.queue.then(async () => {
				const result = await request()
				this.fromServer(result.settings)
				return result
			})
			// A failed one must not hold back later changes
			this.queue = done.then(() => {}, () => {})
			return done
		},

		/**
		 * Take over settings that the server changed itself, keeping what is not
		 * saved yet.
		 *
		 * @param {object} settings from the server
		 */
		fromServer(settings) {
			for (const [key, value] of Object.entries(settings ?? {})) {
				if (LISTS.includes(key)) {
					this[key] = mergeList(this.server[key], value, this[key])
				} else if (JSON.stringify(this[key]) === JSON.stringify(this.server[key])) {
					this[key] = value
				}
				this.server[key] = value
			}
		},

		// The page is opened anew: switches show what is so, nothing to warn of
		resetStatus() {
			this.failed = this.failed.filter((key) => typeof this[key] !== 'boolean')
			this.saveState = this.failed.length ? 'error' : 'idle'
		},
	},
})
