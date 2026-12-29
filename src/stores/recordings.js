import { getCurrentUser } from '@nextcloud/auth'
import { defineStore } from 'pinia'
import { markRaw } from 'vue'
import { addAttachment } from '../api.js'
import { storage } from '../utils/recordingStorage.js'

const uid = () => getCurrentUser()?.uid ?? ''

/**
 * One tab at a time may send a recording, so it does not arrive twice.
 *
 * @param {string} id recording
 * @param {() => Promise<string>} task runs only when nobody else holds the recording
 */
function exclusively(id, task) {
	if (!navigator.locks) {
		return task()
	}
	return navigator.locks.request(`cloudink:recording:${id}`, { ifAvailable: true }, (lock) => (lock ? task() : 'busy'))
}

// What became of a recording is kept twice, as the browser may be unable to
// delete it: in the recording itself, and in a note apart from it. The note
// outlives the recording, as a tab that was open all along may still hold that one
const NOTE = 'cloudink:recording:'
const NOTES_KEPT_MS = 90 * 24 * 60 * 60 * 1000
// Each account's notes apart, so that one can remove its own and no others
const noteKey = (id) => `${NOTE}${uid()}:${id}`
// An id starts with the time it was made at
const idOf = (key) => key.slice(key.lastIndexOf(':') + 1)

/**
 * @param {string} id recording
 * @param {'sent'|'discarded'} what became of it
 * @return {boolean} false when nothing could be noted
 */
function note(id, what) {
	try {
		window.localStorage.setItem(noteKey(id), what)
		return true
	} catch (e) {
		console.error('Cloudink: could not note what became of the recording', e)
		return false
	}
}

/**
 * @param {string} id recording
 * @return {?string|undefined} what became of it, null without a note,
 * undefined when the browser cannot say
 */
function noteOf(id) {
	try {
		return window.localStorage.getItem(noteKey(id))
	} catch {
		return undefined
	}
}

/**
 * Remove the notes about recordings the browser no longer holds.
 *
 * @param {string} prefix of the notes meant
 * @param {string[]} kept ids of the recordings the browser still holds
 * @param {number} [age] only notes older than this; all without it
 * @return {boolean} false when one of those meant is still there
 */
function dropNotes(prefix, kept, age) {
	const meant = () => Object.keys(window.localStorage).filter((key) => key.startsWith(prefix)
		&& !kept.includes(idOf(key))
		&& (age === undefined || Date.now() - parseInt(idOf(key), 10) > age))
	try {
		for (const key of meant()) {
			window.localStorage.removeItem(key)
		}
		return meant().length === 0
	} catch (e) {
		console.error('Cloudink: could not remove the notes about recordings', e)
		return false
	}
}

/**
 * Delete a kept recording.
 *
 * @param {string} id recording
 * @return {Promise<boolean>} false when the browser still holds it
 */
async function forget(id) {
	try {
		await storage.remove(id)
	} catch (e) {
		console.error('Cloudink: could not delete the kept recording', e)
		return false
	}
	return true
}

/**
 * Note what became of a recording, then delete it. A recording that cannot be
 * deleted is overwritten without its audio.
 *
 * @param {string} id recording
 * @param {'sent'|'discarded'} what became of it
 * @return {Promise<{gone: boolean, known: boolean}>} known: a later visit
 * finds out what became of it
 */
async function settle(id, what) {
	let known = note(id, what)
	try {
		const record = await storage.get(id)
		if (record) {
			const { uid: owner, date, name } = record
			await storage.put({ id, uid: owner, date, name, done: what })
			known = true
		}
	} catch (e) {
		console.error('Cloudink: could not mark the kept recording', e)
	}
	return { gone: await forget(id), known }
}

/**
 * Voice notes that are not on the server yet. They belong to no page, so leaving
 * the day while one is uploading loses nothing.
 */
export const useRecordingsStore = defineStore('recordings', {
	state: () => ({
		// {id, date, name, blob, stored, sending, failed, discarded}
		items: [],
		// Recordings that are stopped, but not handed over by the browser yet
		closing: 0,
		// Whether the microphone is recording right now
		live: false,
		// The day's files after the last upload, for an open day
		uploaded: null,
	}),

	getters: {
		// Closing the page would lose these
		unsaved: (state) => state.closing > 0 || state.items.some((item) => !item.stored && !item.discarded),
	},

	actions: {
		/** Recordings left behind by an earlier visit */
		async load() {
			try {
				const records = await storage.all()
				dropNotes(noteKey(''), records.map((record) => record.id), NOTES_KEPT_MS)
				for (const record of records) {
					if (record.uid !== uid() || this.items.some((item) => item.id === record.id)) {
						continue
					}
					const done = record.done ?? noteOf(record.id)
					if ((done && await forget(record.id)) || done === 'sent') {
						continue
					}
					this.items.push({
						...record,
						blob: record.blob ? markRaw(record.blob) : null,
						stored: true,
						sending: false,
						failed: true,
						discarded: done === 'discarded',
					})
				}
			} catch (e) {
				console.error('Cloudink: could not read the kept recordings', e)
			}
		},

		/**
		 * Keep a finished recording first, then send it.
		 *
		 * @param {string} date 'YYYY-MM-DD'
		 * @param {string} name file name
		 * @param {Blob} blob the audio
		 * @return {Promise<'sent'|'failed'|'busy'>}
		 */
		async add(date, name, blob) {
			const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
			this.items.push({ id, uid: uid(), date, name, blob: markRaw(blob), stored: false, sending: true, failed: false, discarded: false })
			const item = this.items[this.items.length - 1]
			try {
				await storage.put({ id, uid: item.uid, date, name, blob })
				item.stored = true
			} catch (e) {
				console.error('Cloudink: could not keep the recording in the browser', e)
			}
			item.sending = false
			// Just recorded: asked for by the one who made it
			return this.send(id, true)
		},

		/**
		 * @param {string} id recording
		 * @param {boolean} [asked] whether the user wants it sent just now
		 * @return {Promise<'sent'|'failed'|'busy'>}
		 */
		async send(id, asked = false) {
			const item = this.items.find((i) => i.id === id)
			if (!item || item.sending || item.discarded) {
				return 'busy'
			}
			item.sending = true
			const result = await exclusively(id, async () => {
				try {
					// Another tab may have sent or discarded it in the meantime
					const noted = noteOf(id)
					let done = noted
					// When the browser cannot say whether it is still wanted, it
					// is not sent: the catch below keeps it for later
					if (!done && item.stored) {
						const record = await storage.get(id)
						if (!record) {
							this.drop(id)
							return 'sent'
						}
						done = record.done
					}
					if (done) {
						if (!await forget(id) && done === 'discarded') {
							item.discarded = true
						} else {
							this.drop(id)
						}
						return 'sent'
					}
					// A kept one may have been discarded, here or in another tab,
					// with only a note to show for it. Without the notes only the
					// user knows, so it is not sent by itself
					if (noted === undefined && item.stored && !asked) {
						item.failed = true
						return 'failed'
					}
					const files = await addAttachment(item.date, item.blob, item.name, id)
					// On the server now: never to be sent again
					if (item.stored) {
						await settle(id, 'sent')
					}
					this.drop(id)
					this.uploaded = { date: item.date, files }
					return 'sent'
				} catch (e) {
					console.error('Cloudink: could not upload the recording', e)
					item.failed = true
					return 'failed'
				}
			})
			item.sending = false
			return result
		},

		/** @return {Promise<object[]>} the ones that could not be sent */
		async sendAll() {
			const failed = []
			for (const { id } of [...this.items]) {
				const item = this.items.find((i) => i.id === id)
				if (await this.send(id) === 'failed') {
					failed.push(item)
				}
			}
			return failed
		},

		/**
		 * A discarded recording is never sent, also when the browser cannot
		 * delete it.
		 *
		 * @param {string} id recording
		 * @return {Promise<'gone'|'kept'|'unnoted'|'busy'>} kept: still in the
		 * browser, but not to be sent; unnoted: a later visit may send it;
		 * busy: another tab is sending it
		 */
		async discard(id) {
			const item = this.items.find((i) => i.id === id)
			// One that was never kept cannot come back
			if (!item?.stored) {
				this.drop(id)
				return 'gone'
			}
			// Not while another tab sends it
			return exclusively(id, async () => {
				const { gone, known } = await settle(id, 'discarded')
				if (gone) {
					this.drop(id)
					return 'gone'
				}
				item.discarded = true
				return known ? 'kept' : 'unnoted'
			})
		},

		/**
		 * Remove the user's notes about recordings that are gone: an id tells
		 * when it was made. Only for when no other tab is open that might still
		 * hold one
		 *
		 * @return {Promise<boolean>} false when a note is still there
		 */
		async clearNotes() {
			return dropNotes(noteKey(''), (await storage.all()).map((record) => record.id))
		},

		drop(id) {
			this.items = this.items.filter((item) => item.id !== id)
		},
	},
})
