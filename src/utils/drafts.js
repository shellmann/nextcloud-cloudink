/**
 * Unsaved text is kept in the browser until the server has it. A draft knows
 * which version of the entry it started from, so it never replaces a newer one
 * without asking.
 *
 * Each tab writes drafts of its own. Another one's is only ever copied, and
 * removed when the server has its text or a later one, or the user discarded it.
 * So a wrong guess about which tabs are open can never lose anything.
 */

import { roundDegrees } from './places.js'
import { mergedPrompts, withoutBareQuestions } from './prompts.js'
import { openTabs, tabId } from './tabs.js'

const PREFIX = 'cloudink:draft:'
/**
 * Where the open tabs cannot be told: a draft not written for this long was
 * left behind. An open tab retries every few seconds and writes it anew.
 */
const QUIET_MS = 5 * 60 * 1000

/**
 * @param {string} uid user
 * @param {string} date 'YYYY-MM-DD'
 * @param {string} [tab] who writes it; drafts of older versions have none
 * @return {string} key in the browser's storage
 */
export function draftKey(uid, date, tab = '') {
	return `${PREFIX}${uid}:${date}${tab && `:${tab}`}`
}

/** Reading the property already throws when the browser blocks storage */
function browserStorage() {
	return window.localStorage
}

// The server cleans what it is sent, see EntryService. Two entries are the same
// when nothing of what differs would be left of it there: both sides are held
// to the cases in tests/fixtures/same-entry.json

/** @param {string} text as PHP's trim: a non-breaking space is not a blank */
const trimmed = (text) => text.replace(/^[ \t\n\r\0\v]+|[ \t\n\r\0\v]+$/g, '')

/** @param {?string} text a word or a name, which is one line */
// eslint-disable-next-line no-control-regex
const oneLine = (text) => trimmed((text ?? '').replace(/[\x00-\x1F\x7F]+/g, ' '))

/** @param {?number} value of a coordinate */
const degrees = (value) => value === undefined || value === null ? null : roundDegrees(value)

/** @param {object|null|undefined} place of an entry */
function placeParts(place) {
	const lat = degrees(place?.lat)
	const lon = degrees(place?.lon)
	const name = oneLine(place?.name)
	// A pin only waits beside a name that has no position
	const pin = name !== '' && lat === null ? place?.pin : undefined
	return lat === null && name === '' ? null : [lat, lon, name, degrees(pin?.lat), degrees(pin?.lon)]
}

/** @param {object|null|undefined} place with whether its name was looked up */
function storedPlace(place) {
	const parts = placeParts(place)
	return parts && [...parts, place.auto ?? null]
}

/** @param {object|null} e the way the server stores it */
function normalized(e) {
	// eslint-disable-next-line no-control-regex
	const text = (e?.content ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
	const content = trimmed(text) === '' ? '' : text
	return JSON.stringify([
		content,
		e?.mood ?? null,
		oneLine(e?.moodWord),
		[...new Set(e?.activities ?? [])].sort(),
		storedPlace(e?.place),
		// Whether a line was put there by the app decides if it counts
		content === '' ? [] : (e?.prompts ?? []).filter((prompt) => trimmed(prompt) !== '').sort(),
	])
}

/**
 * What of a draft goes to the server. A field the draft does not have (written
 * by an older version of the app) is left out, so the server keeps its own.
 *
 * @param {object} draft see writeDraft
 * @return {object}
 */
export function draftPayload(draft) {
	return withoutBareQuestions({
		content: draft.content,
		mood: draft.mood,
		moodWord: draft.moodWord,
		...(draft.activities !== undefined && { activities: draft.activities }),
		// null would mean "keep": an empty object removes the place
		...(draft.place !== undefined && { place: draft.place ?? {} }),
		...(draft.prompts !== undefined && { prompts: draft.prompts }),
	})
}

/**
 * @param {object|null} a entry, draft or null for none
 * @param {object|null} b likewise
 * @return {boolean} true when the server would store the same for both
 */
export function sameEntry(a, b) {
	return normalized(a) === normalized(b)
}

/**
 * @param {string} uid user
 * @param {Storage} [storage] for tests
 * @return {{key: string, date: string, tab: string}[]} all drafts, oldest day first
 */
export function listDrafts(uid, storage) {
	try {
		const store = storage ?? browserStorage()
		const start = draftKey(uid, '')
		return Array.from({ length: store.length }, (_, i) => store.key(i))
			.filter((key) => key.startsWith(start))
			.sort()
			.map((key) => {
				const [date, tab = ''] = key.slice(start.length).split(':')
				return { key, date, tab }
			})
	} catch {
		return []
	}
}

/**
 * The drafts this tab may offer or send: its own, and those left by tabs that
 * are closed. One that a copy was made of is represented by the copy.
 *
 * @param {string} uid user
 * @param {object} [options] for tests, but for `quiet`
 * @param {Storage} [options.storage] where the drafts are
 * @param {string} [options.tab] this tab
 * @param {() => Promise<?Set<string>>} [options.tabs] asks which tabs are open
 * @param {number} [options.quiet] where that cannot be told: how long a draft
 * must not have been written to count as left behind
 * @return {Promise<{key: string, date: string, tab: string, draft: object}[]>}
 */
export async function freeDrafts(uid, { storage, tab = tabId, tabs = openTabs, quiet = QUIET_MS } = {}) {
	const found = listDrafts(uid, storage)
		.map((item) => ({ ...item, draft: readDraft(item.key, storage) }))
		.filter(({ draft }) => draft)
	// Copied and not written since: the copy says all it says
	const copied = new Set(found
		.flatMap(({ draft }) => draft.from ?? [])
		.filter(({ key, at }) => found.some((item) => item.key === key && item.draft.at === at))
		.map(({ key }) => key))
	const all = found.filter(({ key }) => !copied.has(key))
	const foreign = (item) => item.tab !== '' && item.tab !== tab
	if (!all.some(foreign)) {
		return all
	}
	const open = await tabs()
	return all.filter((item) => !foreign(item)
		|| (open ? !open.has(item.tab) : Date.now() - (item.draft.at ?? 0) >= quiet))
}

/**
 * Copy the newest draft that a closed tab left for a day, unless this tab has
 * one of its own. The original stays until releaseDrafts.
 *
 * @param {string} uid user
 * @param {string} date 'YYYY-MM-DD'
 * @param {object} [options] see freeDrafts
 * @return {Promise<object|null>} the draft of this tab, or the copy; its `from`
 * names the originals
 */
export async function claimDraft(uid, date, options = {}) {
	const { storage, tab = tabId } = options
	const own = draftKey(uid, date, tab)
	const mine = readDraft(own, storage)
	if (mine) {
		return mine
	}
	// Also a fresh one where the tabs cannot be told: a copy takes nothing away
	const [newest] = (await freeDrafts(uid, { ...options, quiet: 0 }))
		.filter((item) => item.date === date)
		.sort((a, b) => (b.draft.at ?? 0) - (a.draft.at ?? 0))
	if (!newest) {
		return null
	}
	const { key, draft } = newest
	const copy = { ...draft, from: [...(draft.from ?? []), { key, at: draft.at }] }
	// Without room for it, the tab works with what is returned here
	writeDraft(own, copy, storage)
	return copy
}

/**
 * Remove the originals of a copy, once the server has its text or a later one,
 * or the user discarded it. One written since holds something new and stays.
 *
 * @param {{key: string, at?: number}[]|undefined} from see claimDraft
 * @param {Storage} [storage] for tests
 */
export function releaseDrafts(from, storage) {
	for (const { key, at } of from ?? []) {
		const draft = readDraft(key, storage)
		if (draft && draft.at === at) {
			removeDraft(key, storage)
		}
	}
}

/**
 * @param {string} key see draftKey
 * @param {Storage} [storage] for tests
 * @return {object|null}
 */
export function readDraft(key, storage) {
	try {
		return JSON.parse((storage ?? browserStorage()).getItem(key) ?? 'null')
	} catch {
		return null
	}
}

/**
 * @param {string} key see draftKey
 * @param {object} draft {content, mood, moodWord, activities, place, base, sent, at, from}
 * @param {Storage} [storage] for tests
 * @return {boolean} false when the browser cannot keep it (full, private mode);
 * an older draft under the key stays then
 */
export function writeDraft(key, draft, storage) {
	try {
		(storage ?? browserStorage()).setItem(key, JSON.stringify(draft))
		return true
	} catch {
		// The older copy stays: it is better than none, and its base tells
		// whether the entry has moved on since
		return false
	}
}

/**
 * @param {string} key see draftKey
 * @param {Storage} [storage] for tests
 */
export function removeDraft(key, storage) {
	try {
		(storage ?? browserStorage()).removeItem(key)
	} catch {
		// Nothing to remove then
	}
}

/**
 * Remove the draft once the server has it. Something newer may have been
 * written under the same key, which stays.
 *
 * @param {string} key see draftKey
 * @param {object} saved what the server has now
 * @param {Storage} [storage] for tests
 */
export function removeDraftIfSaved(key, saved, storage) {
	const draft = readDraft(key, storage)
	if (draft && sameEntry(withoutBareQuestions(draft), saved)) {
		removeDraft(key, storage)
	}
}

/**
 * What to do with a draft found when a day is opened.
 *
 * @param {object|null} draft from this browser
 * @param {object|null} entry on the server
 * @return {'none'|'discard'|'restore'|'conflict'}
 */
export function resolveDraft(draft, entry) {
	if (!draft) {
		return 'none'
	}
	// Nothing written and nothing to take back: whatever the server has stays
	if (!draft.base && !draft.sent && sameEntry(withoutBareQuestions(draft), null)) {
		return 'discard'
	}
	// A field an older draft does not know about was not changed by it
	const whole = { activities: entry?.activities, place: entry?.place, ...draft }
	if (sameEntry(withoutBareQuestions(whole), entry)) {
		return 'discard'
	}
	// Still the version it started from, or our own write whose answer got lost
	const untouched = (draft.base ?? '') === (entry?.version ?? '')
		|| (draft.sent && sameEntry(draft.sent, entry))
	return untouched ? 'restore' : 'conflict'
}

/**
 * Whether one text already holds the other: it starts with all of it, followed
 * by nothing but new lines or by a new paragraph. Nothing is evened out, as
 * blank lines and spaces can mean something in Markdown, so the longer of two
 * texts is the one kept.
 *
 * @param {string} text the longer one
 * @param {string} other the one to find
 * @return {boolean}
 */
function startsWithAll(text, other) {
	const rest = text.slice(other.length)
	return other.trim() === ''
		|| (text.startsWith(other) && (/^\n*$/.test(rest) || rest.startsWith('\n\n')))
}

/**
 * Both versions of a day in one, so that nothing is lost. There is room for one
 * mood, word and place: where the two differ, this device's stay, and the other
 * version's are written into the text.
 *
 * @param {object} theirs version on the server
 * @param {object} mine version on this device
 * @param {(lost: {mood?: number, moodWord?: string, place?: object}) => string} describe
 * words the values that only fit into the text
 * @return {{content: string, mood: number|null, moodWord: string, activities: string[], place: object|null}}
 */
export function combineEntries(theirs, mine, describe) {
	const a = theirs.content ?? ''
	const b = mine.content ?? ''
	let content = [a, b].filter((text) => text.trim() !== '').join('\n\n')
	if (startsWithAll(a, b)) {
		content = a
	} else if (startsWithAll(b, a)) {
		content = b
	}

	// Before anything is added below: the notes follow the two texts
	const prompts = mergedPrompts(theirs, mine, content)

	const lost = {}
	if (theirs.mood && mine.mood && theirs.mood !== mine.mood) {
		lost.mood = theirs.mood
	}
	const word = (theirs.moodWord ?? '').trim()
	if (word && (mine.moodWord ?? '').trim() && word !== mine.moodWord.trim()) {
		lost.moodWord = word
	}
	const place = placeParts(theirs.place)
	const myPlace = placeParts(mine.place)
	if (place && myPlace && JSON.stringify(place) !== JSON.stringify(myPlace)) {
		lost.place = theirs.place
	}
	if (Object.keys(lost).length > 0) {
		content = [content.replace(/\s+$/, ''), describe(lost)].filter(Boolean).join('\n\n')
	}

	return {
		content,
		...(prompts.length > 0 && { prompts }),
		mood: mine.mood ?? theirs.mood ?? null,
		moodWord: mine.moodWord || theirs.moodWord || '',
		activities: [...new Set([...(theirs.activities ?? []), ...(mine.activities ?? [])])],
		place: (myPlace ? mine.place : theirs.place) ?? null,
	}
}
