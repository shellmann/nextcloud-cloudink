/**
 * The entry of the day that is open: loading it, keeping a draft, saving, and
 * the choice when it was changed somewhere else. The view shows it and passes
 * on what is done there.
 *
 * Where the text is safe:
 * - Every change goes into a draft in this browser right away, and to the
 *   server after a pause. The draft goes when the server has the same.
 * - While a request fails, it is tried again and the draft stays.
 * - `conflict` holds the server's version when it moved on. Nothing is sent
 *   then until one of keepMine, keepTheirs or keepBoth was chosen.
 *
 * saveState is 'idle' with something still to send or nothing to say, then
 * 'saving', and 'saved' or 'error'.
 */

import { t } from '@nextcloud/l10n'
import { fetchEntry, fetchWeather, saveEntry } from '../api.js'
import { claimDraft, combineEntries, draftKey, readDraft, releaseDrafts, removeDraft, resolveDraft, sameEntry, writeDraft } from './drafts.js'
import { moodByValue } from './mood.js'
import { describePlace } from './places.js'
import { keptPrompts, withoutBareQuestions } from './prompts.js'
import { openDay } from './sync.js'
import { tabId } from './tabs.js'
import { weatherFor, weatherThere } from './weather.js'

const SAVE_DELAY_MS = 800
const RETRY_DELAY_MS = 5000
// A day that did not load is asked for again, ever less often
const RELOAD_MS = [3000, 10000, 30000, 60000]

/** What the server answers for a day it has nothing of */
const nothing = () => ({ content: '', mood: null, moodWord: null, version: '' })

/**
 * The words for what of the other version only fits into the text.
 *
 * @param {{mood?: number, moodWord?: string, place?: object}} values left over
 * @return {string}
 */
function describeOther({ mood, moodWord, place }) {
	const lines = []
	const feeling = [mood && moodByValue(mood).label(), moodWord].filter(Boolean).join(', ')
	if (feeling) {
		lines.push(t('cloudink', 'Mood in the other version: {value}', { value: feeling }, { escape: false }))
	}
	if (place) {
		lines.push(t('cloudink', 'Place in the other version: {value}', { value: describePlace(place) }, { escape: false }))
	}
	return lines.join('\n\n')
}

export class DayEntry {
	/**
	 * @param {object} options options
	 * @param {string} options.uid user
	 * @param {() => boolean} options.wantsWeather whether weather is looked up
	 * @param {(shown: boolean) => void} options.stored the server took a save; true
	 * when it was of the day still open
	 */
	constructor({ uid, wantsWeather, stored }) {
		Object.assign(this, { uid, wantsWeather, stored })
		this.date = ''
		this.loading = true
		this.loadError = false
		// Raised to rebuild the editor with other content
		this.generation = 0
		this.lastInput = 0
		this.savePromise = null
		this.saveTimer = null
		this.retryTimer = null
		this.reloadTimer = null
		this.failures = 0
		this.failedDate = null
		this.weatherAsked = null
		this.reset()
	}

	/** Everything that belongs to one day only */
	reset() {
		this.apply(null)
		// Fetched by the server for a day with a position, kept with it
		this.knownWeather = null
		this.dirty = false
		this.saveState = 'idle'
		this.draftStored = true
		// Version of the entry the text in the editor is based on
		this.base = ''
		// What was last sent, to recognise our own write
		this.lastSent = null
		// Drafts of closed tabs that this one has copied
		this.sources = []
		// The other version, while the user has to choose
		this.conflict = null
	}

	/** @param {object|null} entry whose fields are shown */
	apply(entry) {
		this.content = entry?.content ?? ''
		this.mood = entry?.mood ?? null
		this.moodWord = entry?.moodWord ?? ''
		this.activities = entry?.activities ?? []
		this.place = entry?.place ?? null
		// Questions the app put into the text, see prompts.js
		this.prompts = entry?.prompts ?? []
	}

	/** @return {object} the fields as they are now, safe to keep */
	current() {
		const { content, mood, moodWord, activities, place, prompts } = this
		return { content, mood, moodWord, activities: [...activities], place: place && { ...place }, prompts: [...prompts] }
	}

	/** Only where it was looked up for: another version or a draft may put the day elsewhere */
	get weather() {
		return weatherFor(this.knownWeather, this.place)
	}

	/** Whether something is not on the server yet */
	get unsaved() {
		return this.dirty || this.savePromise !== null
	}

	/** Marked like the server counts it, and like it will once it has the newest text */
	get filled() {
		if (this.loading) {
			return false
		}
		return !sameEntry(withoutBareQuestions(this.current()), null) || Boolean(this.base && !this.dirty)
	}

	get draftKey() {
		return draftKey(this.uid, this.date, tabId)
	}

	/** @param {string} date 'YYYY-MM-DD' of the day to open */
	async open(date) {
		this.date = date
		openDay.date = date
		this.stopTimers()
		if (date !== this.failedDate) {
			this.failures = 0
		}
		this.loading = true
		this.loadError = false
		this.reset()
		// Take over what a closed tab left for this day
		const claimed = claimDraft(this.uid, date)
		try {
			const entry = await fetchEntry(date)
			const left = await claimed
			if (date !== this.date) {
				return
			}
			this.apply(entry)
			this.base = entry?.version ?? ''
			this.showWeather(entry)
			this.openDraft(entry, left)
		} catch (e) {
			console.error('Cloudink: could not load entry', e)
			const left = await claimed
			if (date === this.date) {
				this.openOffline(left)
				if (this.loadError) {
					this.reloadLater()
				}
			}
		} finally {
			if (date === this.date) {
				this.loading = false
			}
		}
	}

	reload() {
		return this.open(this.date)
	}

	// One failed request must not leave the day closed
	reloadLater() {
		this.failedDate = this.date
		const wait = RELOAD_MS[Math.min(this.failures, RELOAD_MS.length - 1)]
		this.failures++
		this.reloadTimer = setTimeout(() => this.reload(), wait)
	}

	/** The connection is back */
	retry() {
		return this.loadError ? this.reload() : this.save()
	}

	// A draft left on this device (closed tab, lost connection) is saved again,
	// unless the entry has changed in the meantime
	openDraft(entry, left) {
		// Without room, the copy exists only here
		const draft = readDraft(this.draftKey) ?? left
		this.sources = draft?.from ?? []
		// A field an older draft does not have stays as the entry has it
		const whole = { activities: entry?.activities, place: entry?.place, prompts: entry?.prompts, ...draft }
		switch (resolveDraft(draft, entry)) {
			case 'discard':
				this.discardDraft()
				break
			case 'restore':
				this.apply(whole)
				this.changed()
				break
			case 'conflict':
				this.apply(whole)
				this.base = draft.base ?? ''
				this.lastSent = draft.sent ?? null
				this.dirty = true
				this.conflict = entry ?? nothing()
				break
		}
	}

	// Without a connection, write on in the draft; saving checks later whether
	// the entry has changed
	openOffline(left) {
		const draft = readDraft(this.draftKey) ?? left
		this.sources = draft?.from ?? []
		if (!draft) {
			this.loadError = true
			return
		}
		this.apply(draft)
		this.base = draft.base ?? ''
		this.lastSent = draft.sent ?? null
		this.dirty = true
		this.saveState = 'error'
		this.retryTimer = setTimeout(() => this.save(), RETRY_DELAY_MS)
	}

	/** @param {string} content text as typed */
	write(content) {
		this.prompts = keptPrompts(this.prompts, this.content, content)
		this.content = content
		this.changed()
	}

	/**
	 * @param {string} content text with something the app put into it
	 * @param {string[]} [prompts] the questions among that
	 */
	insert(content, prompts = []) {
		this.content = content
		this.prompts = [...this.prompts, ...prompts]
		this.changed()
	}

	/** @param {{mood?: ?number, moodWord?: string, activities?: string[], place?: ?object}} fields chosen */
	set(fields) {
		if ('place' in fields && (fields.place?.lat !== this.place?.lat || fields.place?.lon !== this.place?.lon)) {
			// Also a position asked for before needs its weather again
			this.weatherAsked = null
		}
		Object.assign(this, fields)
		this.changed()
	}

	/** Keep the draft up to date and send it after a pause */
	changed() {
		this.dirty = true
		this.lastInput = Date.now()
		if (this.saveState !== 'error') {
			this.saveState = 'idle'
		}
		clearTimeout(this.saveTimer)
		// Only a question on a day the server does not have: nothing to keep
		if (!this.conflict && !this.base && !this.lastSent && sameEntry(withoutBareQuestions(this.current()), null)) {
			this.dirty = false
			this.saveState = 'idle'
			clearTimeout(this.retryTimer)
			this.discardDraft()
			return
		}
		this.storeDraft()
		if (!this.conflict) {
			this.saveTimer = setTimeout(() => this.save(), SAVE_DELAY_MS)
		}
	}

	storeDraft() {
		this.draftStored = writeDraft(this.draftKey, {
			...this.current(),
			base: this.base,
			sent: this.lastSent,
			at: Date.now(),
			from: this.sources,
		})
	}

	// The server has this text, or the user does not want it
	discardDraft() {
		removeDraft(this.draftKey)
		releaseDrafts(this.sources)
		this.sources = []
	}

	async save() {
		clearTimeout(this.saveTimer)
		clearTimeout(this.retryTimer)
		if (this.conflict) {
			return
		}
		if (this.savePromise) {
			// One save at a time; the newest text follows when this one is done
			await this.savePromise.catch(() => {})
		}
		if (!this.dirty || this.savePromise) {
			await this.savePromise?.catch(() => {})
			return
		}
		const date = this.date
		const key = this.draftKey
		const payload = withoutBareQuestions(this.current())
		const sentBefore = this.lastSent
		const sources = this.sources
		this.lastSent = payload
		this.storeDraft()
		this.dirty = false
		this.saveState = 'saving'
		this.savePromise = saveEntry(date, { ...payload, base: this.base })
		let again = false
		try {
			const saved = await this.savePromise
			// What was sent follows from the drafts copied, so they are done
			releaseDrafts(sources)
			if (this.sources === sources) {
				this.sources = []
			}
			if (date === this.date) {
				this.base = saved?.version ?? ''
				if (sameEntry(withoutBareQuestions(this.current()), payload)) {
					// All on the server, also an older copy is of no use now
					removeDraft(key)
				} else {
					this.storeDraft()
				}
				this.saveState = 'saved'
				this.showWeather(saved)
			}
			this.stored(date === this.date)
		} catch (e) {
			console.error('Cloudink: saving failed', e)
			if (date === this.date) {
				this.dirty = true
				again = this.onSaveError(e, sentBefore)
			}
		} finally {
			this.savePromise = null
		}
		if (again) {
			await this.save()
		}
	}

	/**
	 * @param {object} error of the request
	 * @param {object|null} sentBefore what the request before sent
	 * @return {boolean} true to save again at once
	 */
	onSaveError(error, sentBefore) {
		if (error.response?.status !== 409) {
			this.saveState = 'error'
			this.retryTimer = setTimeout(() => this.save(), RETRY_DELAY_MS)
			return false
		}
		const theirs = error.response.data?.entry ?? nothing()
		this.saveState = 'idle'
		if (sentBefore && sameEntry(theirs, sentBefore)) {
			// Our own earlier write; only its answer got lost
			this.base = theirs.version
			return true
		}
		this.conflict = theirs
		this.lastSent = sentBefore
		this.storeDraft()
		return false
	}

	/** Send what is not on the server yet, without the pause */
	async flush() {
		if (this.unsaved) {
			await this.save()
		}
	}

	/** Leave the text behind, as the user asked for */
	abandon() {
		clearTimeout(this.saveTimer)
		clearTimeout(this.retryTimer)
		this.dirty = false
		this.conflict = null
	}

	keepMine() {
		this.base = this.conflict.version
		this.conflict = null
		this.changed()
		this.save()
	}

	keepTheirs() {
		const theirs = this.conflict
		this.apply(theirs)
		this.weatherAsked = null
		this.showWeather(theirs)
		this.base = theirs.version
		this.conflict = null
		this.lastSent = null
		this.dirty = false
		this.discardDraft()
		this.generation++
	}

	keepBoth() {
		this.apply(combineEntries(this.conflict, this.current(), describeOther))
		this.base = this.conflict.version
		this.conflict = null
		this.generation++
		this.changed()
		this.save()
	}

	/** @param {object|null} entry whose weather is shown, or looked up */
	showWeather(entry) {
		this.knownWeather = weatherThere(entry?.place, entry?.weather)
		this.lookUpWeather(entry)
	}

	async lookUpWeather(entry) {
		// Once per position, also when nothing is found
		const key = entry && `${entry.date}:${entry.place?.lat},${entry.place?.lon}`
		if (!this.wantsWeather() || entry?.place?.lat === undefined || entry.weather || key === this.weatherAsked) {
			return
		}
		this.weatherAsked = key
		try {
			const weather = await fetchWeather(entry.date)
			if (entry.date === this.date) {
				this.knownWeather = weatherThere(entry.place, weather)
			}
		} catch (e) {
			console.error('Cloudink: no weather', e)
		}
	}

	stopTimers() {
		clearTimeout(this.saveTimer)
		clearTimeout(this.retryTimer)
		clearTimeout(this.reloadTimer)
	}

	/** The view is gone */
	close() {
		openDay.date = null
		this.stopTimers()
	}
}
