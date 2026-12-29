import { loadState } from '@nextcloud/initial-state'
import { defineStore } from 'pinia'
import { fetchLock, unlockPin } from '../api.js'
import { useRecordingsStore } from './recordings.js'

/** How often a tab tells the others about input, at most */
const TELL_MS = 5000

// Input in one tab counts for all, and "Lock now" locks all
const otherTabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('cloudink-lock') : null

/**
 * The PIN lock of this page. It only covers what is on screen: everything stays
 * as it is underneath, and saving goes on.
 */
export const useLockStore = defineStore('lock', {
	state: () => {
		const { enabled, after } = loadState('cloudink', 'lock', { enabled: false, after: 5 })
		return {
			enabled,
			// Minutes without input
			after,
			// Asked for when the page is opened
			locked: enabled,
			// Pages are only built once somebody got in
			opened: !enabled,
			lastInput: Date.now(),
			toldAt: 0,
		}
	},

	actions: {
		/** @return {boolean} whether the time without input is over */
		expired() {
			return this.enabled && !this.locked && Date.now() - this.lastInput >= this.after * 60000
		},

		/** Some input. After a long pause, e.g. sleep, it locks instead */
		touch() {
			if (!this.enabled || this.locked) {
				return
			}
			if (this.expired()) {
				this.locked = true
				return
			}
			const now = Date.now()
			this.lastInput = now
			if (now - this.toldAt >= TELL_MS) {
				this.toldAt = now
				otherTabs?.postMessage('input')
			}
		},

		/** Looked at every few seconds */
		check() {
			// Whoever speaks does not touch anything: a recording is not a pause
			if (useRecordingsStore().live && !this.locked) {
				this.touch()
				this.lastInput = Date.now()
			} else if (this.expired()) {
				this.locked = true
			}
		},

		/** "Lock now", also in the other tabs */
		lockAll() {
			if (this.enabled) {
				this.locked = true
				otherTabs?.postMessage('lock')
			}
		},

		/**
		 * What the server says about the lock now.
		 *
		 * @param {{enabled: boolean, after: number}} state of the lock
		 */
		apply({ enabled, after }) {
			// Just switched on: not at once, the user is here
			if (enabled && !this.enabled) {
				this.lastInput = Date.now()
			}
			this.enabled = enabled
			this.after = after
			if (!enabled) {
				this.locked = false
				this.opened = true
			}
		},

		/**
		 * The user changed the lock here: the other tabs ask for it again
		 *
		 * @param {{enabled: boolean, after: number}} state of the lock
		 */
		changed(state) {
			this.apply(state)
			this.lastInput = Date.now()
			otherTabs?.postMessage('changed')
		},

		/** Another tab or device may have changed it */
		async refresh() {
			try {
				this.apply(await fetchLock())
			} catch (e) {
				console.error('Cloudink: could not ask for the lock', e)
			}
		},

		/**
		 * @param {string} pin as typed
		 * @throws {Error} the request's error, when the PIN was not accepted
		 */
		async unlock(pin) {
			const state = await unlockPin(pin)
			this.lastInput = Date.now()
			this.locked = false
			this.opened = true
			this.apply(state)
		},

		/** Hear from the other tabs */
		listen() {
			if (otherTabs) {
				otherTabs.onmessage = ({ data }) => {
					if (data === 'input' && !this.locked) {
						this.lastInput = Date.now()
					} else if (data === 'lock' && this.enabled) {
						this.locked = true
					} else if (data === 'changed') {
						this.refresh()
					}
				}
			}
		},
	},
})
