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

/**
 * Voice notes that are not on the server yet. They belong to no page, so leaving
 * the day while one is uploading loses nothing.
 */
export const useRecordingsStore = defineStore('recordings', {
	state: () => ({
		// {id, date, name, blob, stored, sending, failed}
		items: [],
		// Recordings that are stopped, but not handed over by the browser yet
		closing: 0,
		// The day's files after the last upload, for an open day
		uploaded: null,
	}),

	getters: {
		// Closing the page would lose these
		unsaved: (state) => state.closing > 0 || state.items.some((item) => !item.stored),
	},

	actions: {
		/** Recordings left behind by an earlier visit */
		async load() {
			try {
				for (const record of await storage.all()) {
					if (record.uid === uid() && !this.items.some((item) => item.id === record.id)) {
						this.items.push({ ...record, blob: markRaw(record.blob), stored: true, sending: false, failed: true })
					}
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
			this.items.push({ id, uid: uid(), date, name, blob: markRaw(blob), stored: false, sending: true, failed: false })
			const item = this.items[this.items.length - 1]
			try {
				await storage.put({ id, uid: item.uid, date, name, blob })
				item.stored = true
			} catch (e) {
				console.error('Cloudink: could not keep the recording in the browser', e)
			}
			item.sending = false
			return this.send(id)
		},

		/**
		 * @param {string} id recording
		 * @return {Promise<'sent'|'failed'|'busy'>}
		 */
		async send(id) {
			const item = this.items.find((i) => i.id === id)
			if (!item || item.sending) {
				return 'busy'
			}
			item.sending = true
			const result = await exclusively(id, async () => {
				try {
					// Another tab may have sent it in the meantime
					if (item.stored && !await storage.get(id).catch(() => true)) {
						this.drop(id)
						return 'sent'
					}
					const files = await addAttachment(item.date, item.blob, item.name)
					await storage.remove(id).catch(() => {})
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

		async discard(id) {
			await storage.remove(id).catch((e) => console.error('Cloudink: could not discard the recording', e))
			this.drop(id)
		},

		drop(id) {
			this.items = this.items.filter((item) => item.id !== id)
		},
	},
})
