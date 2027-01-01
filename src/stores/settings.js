import { showError, showSuccess } from '@nextcloud/dialogs/toast'
import { loadState } from '@nextcloud/initial-state'
import { t } from '@nextcloud/l10n'
import { defineStore } from 'pinia'
import { fetchSettings, saveSettings } from '../api.js'
import { mergeList } from '../utils/lists.js'
import { services } from '../utils/services.js'
import { mergeTemplates } from '../utils/templates.js'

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
	dailyQuestions: [],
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
	// false when the administrator's address for the map is not valid
	mapAvailable: true,
	// the map service is another than the one agreed to
	mapChanged: false,
	// which services the server asks now
	mapServices: '',
}

/** Saved as changes to what the server has, not as a whole */
const LISTS = ['activities', 'templates']

// Tells the other tabs that a switch for the map changed
const otherTabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('cloudink-settings') : null

// The toasts on screen, so that quick changes do not pile them up
let successToast = null
let errorToast = null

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

	getters: {
		// The page was loaded with other services than the server asks now: what
		// it shows is not what would be agreed to
		mapStale: (state) => state.mapServices !== services().id,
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
				// An agreement to the map says which services were shown
				if (payload.map === true) {
					payload.mapServices = services().id
				}
				let ok = true
				let refused = false
				try {
					const saved = await saveSettings(lists.length ? { ...payload, base } : payload)
					// Right after an update by hand the old PHP may still run. It
					// answers without having heard of a new setting, and drops
					// what is new about templates: a server that does not know
					// the questions of the day is that old
					if (saved && (keys.some((key) => !(key in saved))
						|| (keys.includes('templates') && !('dailyQuestions' in saved)))) {
						throw new Error('the server is older than this page')
					}
					refused = payload.map === true && saved?.map === false && saved.mapServices !== payload.mapServices
					for (const key of keys) {
						// The server's list may hold more, added by another tab or
						// device. A later change here started from what was sent.
						if (LISTS.includes(key) && this.changes[key] === mine[key]) {
							this[key] = saved?.[key] ?? payload[key]
							this.server[key] = this[key]
						} else {
							// A later change of a list started from what was sent
							this.server[key] = LISTS.includes(key) ? payload[key] : saved?.[key] ?? payload[key]
							// The server may have decided otherwise
							if (!LISTS.includes(key) && this.changes[key] === mine[key]) {
								this[key] = this.server[key]
							}
						}
					}
					this.failed = this.failed.filter((key) => !keys.includes(key))
					if (keys.includes('map') || keys.includes('places')) {
						otherTabs?.postMessage('changed')
					}
					// What else the server derives or changed with it
					for (const [key, value] of Object.entries(saved ?? {})) {
						if (keys.includes(key) || LISTS.includes(key) || this.failed.includes(key)) {
							continue
						}
						if (this.changes[key] === mine[key]) {
							this[key] = value
						}
						this.server[key] = value
					}
				} catch (e) {
					ok = false
					console.error('Cloudink: could not save settings', e)
					// A later change of the same setting decides for itself
					const last = keys.filter((key) => this.changes[key] === mine[key])
					for (const key of last.filter((k) => typeof change[k] === 'boolean')) {
						this[key] = this.server[key]
					}
					this.failed = [...new Set([...this.failed, ...last])]
				}
				this.saveState = this.failed.length ? 'error' : 'saved'
				if (refused) {
					successToast?.hideToast()
					errorToast?.hideToast()
					errorToast = showError(t('cloudink', 'The map service changed while this page was open. Reload the page to see the new one.'))
				} else {
					this.announce(ok)
				}
			})
			return this.queue
		},

		/**
		 * Tell how the last save went. The error stays in sight while another
		 * setting is still not saved.
		 *
		 * @param {boolean} ok whether it reached the server
		 */
		announce(ok) {
			successToast?.hideToast()
			if (!ok || !this.failed.length) {
				errorToast?.hideToast()
			}
			if (ok) {
				successToast = showSuccess(t('cloudink', 'Saved'))
			} else {
				errorToast = showError(t('cloudink', 'The settings could not be saved. Try again later.'))
			}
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
		 * Look what the server has now: another tab or device may have changed
		 * it, above all switched the map off.
		 *
		 * @return {Promise<boolean>} false when the server could not be asked
		 */
		async refresh() {
			try {
				await this.runOnServer(async () => ({ settings: await fetchSettings() }))
				return true
			} catch (e) {
				console.error('Cloudink: could not load the settings', e)
				return false
			}
		},

		/** Follow changes made in other tabs */
		listen() {
			if (otherTabs) {
				otherTabs.onmessage = () => this.refresh()
			}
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
					const merge = key === 'templates' ? mergeTemplates : mergeList
					this[key] = merge(this.server[key], value, this[key])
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
