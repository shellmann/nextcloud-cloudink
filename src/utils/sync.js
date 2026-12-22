import { draftPayload, freeDrafts, readDraft, releaseDrafts, removeDraft, removeDraftIfSaved, sameEntry, writeDraft } from './drafts.js'

/** The day open in the editor; it takes care of its own draft */
export const openDay = { date: null }

/**
 * Send drafts left behind by a lost connection or a closed tab. Those of other
 * open tabs are theirs to send.
 *
 * @param {object} options options
 * @param {string} options.uid user
 * @param {(date: string, payload: object) => Promise<object|null>} options.save saves an entry
 * @param {Storage} [options.storage] for tests
 * @param {string} [options.tab] for tests
 * @param {() => Promise<?Set<string>>} [options.tabs] for tests
 * @return {Promise<{saved: string[], conflicts: string[]}>}
 */
export async function syncDrafts({ uid, save, storage, tab, tabs }) {
	const saved = []
	const conflicts = []
	for (const { key, date } of await freeDrafts(uid, { storage, tab, tabs })) {
		const draft = readDraft(key, storage)
		if (!draft || date === openDay.date) {
			continue
		}
		const payload = draftPayload(draft)
		// Nothing was written and the server has nothing of it
		if (!draft.base && !draft.sent && sameEntry(payload, null)) {
			removeDraft(key, storage)
			releaseDrafts(draft.from, storage)
			continue
		}
		// Marked with what is being sent, so a lost answer is recognised later
		let mark = { ...draft, base: draft.base ?? '', sent: payload }
		writeDraft(key, mark, storage)
		// Without room for the mark, the draft is still there as it was
		let stored = JSON.stringify(readDraft(key, storage))
		// Another tab, or this one, may write the draft while a request is on
		// its way. It is newer then and must not be touched.
		const untouched = () => JSON.stringify(readDraft(key, storage)) === stored
		const done = () => {
			removeDraftIfSaved(key, payload, storage)
			releaseDrafts(draft.from, storage)
		}
		const send = async () => {
			await save(date, { ...payload, base: mark.base })
			done()
			saved.push(date)
		}
		try {
			await send()
		} catch (e) {
			if (e.response?.status !== 409) {
				// Still no connection; try again later
				break
			}
			const theirs = e.response.data?.entry ?? null
			if (sameEntry(theirs, payload)) {
				done()
			} else if (!untouched()) {
				// The next round looks at the newer draft
				continue
			} else if (draft.sent && sameEntry(theirs, draft.sent)) {
				mark = { ...mark, base: theirs?.version ?? '' }
				writeDraft(key, mark, storage)
				stored = JSON.stringify(readDraft(key, storage))
				await send().catch(() => {})
			} else {
				// Keep the draft as it was; the user chooses when opening the day
				writeDraft(key, draft, storage)
				conflicts.push(date)
			}
		}
	}
	return { saved, conflicts }
}
