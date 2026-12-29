import { listDrafts, removeDraft } from './drafts.js'
import { storage as recordingStorage } from './recordingStorage.js'
import { openTabs, tabId } from './tabs.js'

/** The other things Cloudink remembers here, without content of the journal */
const PREFERENCES = ['cloudink:formatting']

/** @return {Promise<?number>} other open tabs of Cloudink; null when that cannot be told */
export async function otherTabs() {
	const open = await openTabs()
	return open && [...open].filter((tab) => tab !== tabId).length
}

/**
 * What this browser keeps of a user. Throws when it cannot be read, so that
 * "nothing there" is never said without having looked.
 *
 * @param {string} uid user
 * @return {Promise<{days: string[], recordings: object[], preferences: string[]}>}
 * days with unsaved text, the voice notes as they are stored, and what else is
 * kept
 */
export async function localData(uid) {
	// Reading it throws where the browser blocks storage; listDrafts would not
	window.localStorage.getItem('cloudink:probe')
	const days = [...new Set(listDrafts(uid).map(({ date }) => date))].sort()
	const recordings = (await recordingStorage.all()).filter((record) => record.uid === uid)
	const preferences = PREFERENCES.filter((key) => window.localStorage.getItem(key) !== null)
	return { days, recordings, preferences }
}

/**
 * Remove the user's unsaved text and what else is kept; voice notes are removed
 * by their store, which knows about other tabs.
 *
 * @param {string} uid user
 */
export function removeLocalText(uid) {
	for (const { key } of listDrafts(uid)) {
		removeDraft(key)
	}
	for (const key of PREFERENCES) {
		removeDraft(key)
	}
}
