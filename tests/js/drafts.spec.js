import { describe, expect, it } from 'vitest'
import { claimDraft, combineEntries, draftKey, freeDrafts, listDrafts, readDraft, releaseDrafts, removeDraftIfSaved, resolveDraft, sameEntry, writeDraft } from '../../src/utils/drafts.js'
import { openDay, syncDrafts } from '../../src/utils/sync.js'
import { announce, openTabs } from '../../src/utils/tabs.js'
import { appendQuestions } from '../../src/utils/templates.js'

const memory = () => {
	const map = new Map()
	return {
		get length() {
			return map.size
		},
		key: (i) => [...map.keys()][i],
		getItem: (k) => map.get(k) ?? null,
		setItem: (k, v) => map.set(k, v),
		removeItem: (k) => map.delete(k),
	}
}

const draftDates = (uid, storage) => listDrafts(uid, storage).map((d) => d.date)

const full = () => ({ ...memory(), setItem: () => { throw new Error('quota') } })

const entry = (content, version) => ({ content, mood: null, moodWord: null, version })
const draft = (content, base, sent) => ({ content, mood: null, moodWord: '', base, sent })

const httpError = (status, data) => Object.assign(new Error(String(status)), { response: { status, data } })

describe('drafts', () => {
	it('reports when the browser cannot keep a copy', () => {
		expect(writeDraft('k', draft('a', ''), full())).toBe(false)
		expect(writeDraft('k', draft('a', ''), memory())).toBe(true)
	})

	it('keeps the older copy when there is no room for a newer one', () => {
		const storage = memory()
		writeDraft('k', draft('older', ''), storage)
		writeDraft('k', draft('newer', ''), { ...storage, setItem: () => { throw new Error('quota') } })
		expect(readDraft('k', storage).content).toBe('older')
	})

	it('keeps a draft that cannot be copied where it is', async () => {
		const storage = memory()
		writeDraft(draftKey('u', '2026-01-01', 'gone'), draft('left', ''), storage)
		const noRoom = { ...memory(), key: storage.key, getItem: storage.getItem, removeItem: storage.removeItem, setItem: () => { throw new Error('quota') } }
		Object.defineProperty(noRoom, 'length', { get: () => storage.length })
		const found = await claimDraft('u', '2026-01-01', { storage: noRoom, tab: 'c', tabs: async () => new Set() })
		expect(found.content).toBe('left')
		expect(listDrafts('u', storage).map((d) => d.tab)).toEqual(['gone'])
	})

	it('never replaces a newer entry without asking', () => {
		expect(resolveDraft(draft('mine', 'v1'), entry('theirs', 'v2'))).toBe('conflict')
		expect(resolveDraft(draft('mine', ''), entry('theirs', 'v2'))).toBe('conflict')
		// deleted elsewhere
		expect(resolveDraft(draft('mine', 'v1'), null)).toBe('conflict')
		// written by an older version of the app, without a base
		expect(resolveDraft({ content: 'mine' }, entry('theirs', 'v2'))).toBe('conflict')
	})

	it('restores a draft the server has not moved past', () => {
		expect(resolveDraft(draft('mine', 'v1'), entry('old', 'v1'))).toBe('restore')
		expect(resolveDraft(draft('mine', ''), null)).toBe('restore')
		expect(resolveDraft(draft('mine more', 'v1', { content: 'mine' }), entry('mine', 'v2'))).toBe('restore')
	})

	it('drops a draft the server already has', () => {
		expect(resolveDraft(draft('same', 'v0'), entry('same', 'v1'))).toBe('discard')
		expect(resolveDraft(draft('  ', ''), null)).toBe('discard')
		expect(resolveDraft(null, null)).toBe('none')
	})

	it('keeps a newer draft of another tab', () => {
		const storage = memory()
		writeDraft('k', draft('newer', ''), storage)
		removeDraftIfSaved('k', draft('older', ''), storage)
		expect(readDraft('k', storage).content).toBe('newer')
		removeDraftIfSaved('k', draft('newer', ''), storage)
		expect(readDraft('k', storage)).toBeNull()
	})

	const describe_ = (lost) => JSON.stringify(lost)

	it('combines two versions without losing text', () => {
		expect(combineEntries({ content: 'A', mood: 2 }, { content: 'B', mood: null }, describe_))
			.toEqual({ content: 'A\n\nB', mood: 2, moodWord: '', activities: [], place: null })
		expect(combineEntries({ content: 'A' }, { content: 'A\n\nand more' }, describe_).content).toBe('A\n\nand more')
		expect(combineEntries({ content: 'A\n\nB\n' }, { content: 'A' }, describe_).content).toBe('A\n\nB\n')
		// New lines at the end stay, they may belong to a code block
		expect(combineEntries({ content: '```\ncode' }, { content: '```\ncode\n\n' }, describe_).content).toBe('```\ncode\n\n')
		expect(combineEntries({ content: '```\ncode\n' }, { content: '```\ncode' }, describe_).content).toBe('```\ncode\n')
		// Blank lines in a code block are part of it
		const code = (gap) => `\`\`\`\nx${gap}y\n\`\`\``
		expect(combineEntries({ content: code('\n\n') }, { content: code('\n\n\n') }, describe_).content)
			.toBe(`${code('\n\n')}\n\n${code('\n\n\n')}`)
		// A part of a text is no copy of it
		expect(combineEntries({ content: 'he' }, { content: 'the' }, describe_).content).toBe('he\n\nthe')
		expect(combineEntries({ content: 'the' }, { content: 'he' }, describe_).content).toBe('the\n\nhe')
		expect(combineEntries({ content: 'A' }, { content: 'A and more' }, describe_).content).toBe('A\n\nA and more')
		expect(combineEntries({ content: '' }, { content: 'B' }, describe_).content).toBe('B')
	})

	it('writes a differing mood and word into the text', () => {
		const both = combineEntries(
			{ content: 'A', mood: 2, moodWord: 'tired', activities: ['work'] },
			{ content: 'B', mood: 5, moodWord: 'glad', activities: ['sport'] },
			describe_,
		)
		expect(both.content).toBe('A\n\nB\n\n{"mood":2,"moodWord":"tired"}')
		expect([both.mood, both.moodWord]).toEqual([5, 'glad'])
		expect(both.activities).toEqual(['work', 'sport'])
		// the same mood on both sides needs no note
		expect(combineEntries({ content: 'A', mood: 2 }, { content: 'A', mood: 2 }, describe_).content).toBe('A')
	})

	it('lets an older draft keep what it does not know about', () => {
		const server = { ...entry('same', 'v1'), activities: ['sport'] }
		expect(resolveDraft(draft('same', 'v0'), server)).toBe('discard')
	})

	const two = () => {
		const storage = memory()
		writeDraft(draftKey('u', '2026-01-01', 'a'), { ...draft('from a', ''), at: 1 }, storage)
		writeDraft(draftKey('u', '2026-01-01', 'b'), { ...draft('from b', ''), at: 2 }, storage)
		return storage
	}

	it('keeps the drafts of two tabs for one day apart', async () => {
		const storage = two()
		expect(listDrafts('u', storage).map((d) => d.tab)).toEqual(['a', 'b'])
		const free = await freeDrafts('u', { storage, tab: 'a', tabs: async () => new Set(['a', 'b']) })
		expect(free.map((d) => d.tab)).toEqual(['a'])
	})

	const gone = async () => new Set()

	it('copies the newest draft of a closed tab only', async () => {
		const open = two()
		await claimDraft('u', '2026-01-01', { storage: open, tab: 'c', tabs: async () => new Set(['a', 'b']) })
		expect(readDraft(draftKey('u', '2026-01-01', 'c'), open)).toBeNull()

		const closed = two()
		const copy = await claimDraft('u', '2026-01-01', { storage: closed, tab: 'c', tabs: gone })
		expect(copy.content).toBe('from b')
		expect(readDraft(draftKey('u', '2026-01-01', 'c'), closed)).toEqual(copy)
		// nothing is removed by looking
		expect(listDrafts('u', closed).map((d) => d.tab)).toEqual(['a', 'b', 'c'])
	})

	it('lets the copy stand for the original until it is released', async () => {
		const storage = memory()
		writeDraft(draftKey('u', '2026-01-01', 'a'), { ...draft('left', ''), at: 1 }, storage)
		const copy = await claimDraft('u', '2026-01-01', { storage, tab: 'b', tabs: gone })
		const free = await freeDrafts('u', { storage, tab: 'c', tabs: gone })
		expect(free.map((d) => d.tab)).toEqual(['b'])

		releaseDrafts(copy.from, storage)
		expect(listDrafts('u', storage).map((d) => d.tab)).toEqual(['b'])
	})

	it('releases the originals of a copy of a copy too', async () => {
		const storage = memory()
		writeDraft(draftKey('u', '2026-01-01', 'a'), { ...draft('left', ''), at: 1 }, storage)
		await claimDraft('u', '2026-01-01', { storage, tab: 'b', tabs: gone })
		const copy = await claimDraft('u', '2026-01-01', { storage, tab: 'c', tabs: gone })
		releaseDrafts(copy.from, storage)
		expect(listDrafts('u', storage).map((d) => d.tab)).toEqual(['c'])
	})

	it('keeps an original that was written since', async () => {
		const storage = memory()
		const original = draftKey('u', '2026-01-01', 'a')
		writeDraft(original, { ...draft('first', ''), at: 1 }, storage)
		const copy = await claimDraft('u', '2026-01-01', { storage, tab: 'b', tabs: gone })
		writeDraft(original, { ...draft('first and more', ''), at: 2 }, storage)
		releaseDrafts(copy.from, storage)
		expect(readDraft(original, storage).content).toBe('first and more')
	})

	it('knows the original of a copy there was no room for', async () => {
		const storage = memory()
		writeDraft(draftKey('u', '2026-01-01', 'gone'), { ...draft('left', ''), at: 1 }, storage)
		const noRoom = { key: storage.key, getItem: storage.getItem, removeItem: storage.removeItem, setItem: () => { throw new Error('quota') } }
		Object.defineProperty(noRoom, 'length', { get: () => storage.length })
		const copy = await claimDraft('u', '2026-01-01', { storage: noRoom, tab: 'c', tabs: gone })
		expect(copy.content).toBe('left')
		expect(listDrafts('u', storage).map((d) => d.tab)).toEqual(['gone'])

		releaseDrafts(copy.from, noRoom)
		expect(listDrafts('u', storage)).toEqual([])
	})

	it('takes nothing away when the open tabs cannot be told', async () => {
		const storage = memory()
		writeDraft(draftKey('u', '2026-01-01', 'a'), { ...draft('from a', ''), at: Date.now() }, storage)
		const unknown = async () => null
		// not sent while it is fresh, but offered as a copy
		expect(await freeDrafts('u', { storage, tab: 'c', tabs: unknown })).toEqual([])
		await claimDraft('u', '2026-01-01', { storage, tab: 'c', tabs: unknown })
		expect(listDrafts('u', storage).map((d) => d.tab)).toEqual(['a', 'c'])

		writeDraft(draftKey('u', '2026-01-02', 'a'), { ...draft('old', ''), at: 1 }, storage)
		const free = await freeDrafts('u', { storage, tab: 'x', tabs: unknown })
		expect(free.map((d) => d.date)).toContain('2026-01-02')
	})

	// Locks as browsers keep them: held until the tab that asked is closed
	const lockManager = () => {
		const held = new Set()
		return {
			request: (name) => {
				held.add(name)
				return new Promise(() => {})
			},
			query: async () => ({ held: [...held].map((name) => ({ name })) }),
			close: (name) => held.delete(name),
		}
	}

	it('tells the open tabs from their locks, however busy they are', async () => {
		const locks = lockManager()
		announce('other', locks)
		expect(await openTabs(locks)).toContain('other')
		locks.close('cloudink:tab:other')
		expect(await openTabs(locks)).not.toContain('other')
		expect(await openTabs(null)).toBeNull()
	})

	it('tells a looked-up place name from a typed one, as the server does', () => {
		const at = (auto) => ({ content: 'a', place: { lat: 50, lon: 10, name: 'Smallby', auto } })
		expect(sameEntry(at(true), at(false))).toBe(false)
		expect(sameEntry(at(false), at(false))).toBe(true)
		// that alone is no second place to write into the text
		expect(combineEntries(at(true), at(false), () => 'note').content).toBe('a')
	})

	it('lists only the days of one user', () => {
		const storage = memory()
		writeDraft(draftKey('anna', '2026-02-01'), draft('a', ''), storage)
		writeDraft(draftKey('anna', '2026-01-01'), draft('a', ''), storage)
		writeDraft(draftKey('ben', '2026-03-01'), draft('a', ''), storage)
		expect(draftDates('anna', storage)).toEqual(['2026-01-01', '2026-02-01'])
	})
})

describe('sending drafts left behind', () => {
	const store = (...drafts) => {
		const storage = memory()
		drafts.forEach(([date, d]) => writeDraft(draftKey('u', date), d, storage))
		return storage
	}

	it('saves them with their base and removes them', async () => {
		const storage = store(['2026-01-01', draft('a', 'v1')])
		const calls = []
		const result = await syncDrafts({ uid: 'u', storage, save: async (date, payload) => calls.push([date, payload.base]) })
		expect(calls).toEqual([['2026-01-01', 'v1']])
		expect(result.saved).toEqual(['2026-01-01'])
		expect(draftDates('u', storage)).toEqual([])
	})

	it('leaves a conflicting draft for the user', async () => {
		const storage = store(['2026-01-01', draft('mine', 'v1')])
		const result = await syncDrafts({
			uid: 'u',
			storage,
			save: async () => {
				throw httpError(409, { entry: entry('theirs', 'v2') })
			},
		})
		expect(result.conflicts).toEqual(['2026-01-01'])
		expect(readDraft(draftKey('u', '2026-01-01'), storage)).toEqual(draft('mine', 'v1'))
	})

	it('leaves a draft alone that changed while the request was on its way', async () => {
		for (const theirs of [entry('theirs', 'v2'), entry('mine', 'v2')]) {
			const storage = store(['2026-01-01', draft('mine', 'v1')])
			const key = draftKey('u', '2026-01-01')
			const result = await syncDrafts({
				uid: 'u',
				storage,
				save: async () => {
					writeDraft(key, draft('typed meanwhile', 'v1'), storage)
					throw httpError(409, { entry: theirs })
				},
			})
			expect(result.conflicts).toEqual([])
			expect(readDraft(key, storage).content).toBe('typed meanwhile')
		}
	})

	it('keeps a draft when there is no room and no connection', async () => {
		const storage = store(['2026-01-01', draft('precious', 'v1')])
		storage.setItem = () => { throw new Error('quota') }
		await syncDrafts({
			uid: 'u',
			storage,
			save: async () => {
				throw new Error('offline')
			},
		})
		expect(readDraft(draftKey('u', '2026-01-01'), storage).content).toBe('precious')
	})

	it('still reports a conflict when there is no room', async () => {
		const storage = store(['2026-01-01', draft('mine', 'v1')])
		storage.setItem = () => { throw new Error('quota') }
		const result = await syncDrafts({
			uid: 'u',
			storage,
			save: async () => {
				throw httpError(409, { entry: entry('theirs', 'v2') })
			},
		})
		expect(result.conflicts).toEqual(['2026-01-01'])
		expect(readDraft(draftKey('u', '2026-01-01'), storage).content).toBe('mine')
	})

	it('recognises its own earlier write and sends the newer text', async () => {
		const storage = store(['2026-01-01', draft('mine more', 'v1', { content: 'mine' })])
		const bases = []
		const result = await syncDrafts({
			uid: 'u',
			storage,
			save: async (date, payload) => {
				bases.push(payload.base)
				if (payload.base === 'v1') {
					throw httpError(409, { entry: entry('mine', 'v2') })
				}
			},
		})
		expect(bases).toEqual(['v1', 'v2'])
		expect(result.saved).toEqual(['2026-01-01'])
		expect(draftDates('u', storage)).toEqual([])
	})

	it('keeps drafts while there is no connection', async () => {
		const storage = store(['2026-01-01', draft('a', '')])
		await syncDrafts({
			uid: 'u',
			storage,
			save: async () => {
				throw new Error('offline')
			},
		})
		expect(draftDates('u', storage)).toEqual(['2026-01-01'])
	})

	it('leaves the draft of another open tab to it', async () => {
		const storage = memory()
		writeDraft(draftKey('u', '2026-01-01', 'a'), draft('typing in a', ''), storage)
		writeDraft(draftKey('u', '2026-01-02', 'gone'), draft('left behind', ''), storage)
		const calls = []
		await syncDrafts({ uid: 'u', storage, tab: 'b', tabs: async () => new Set(['a']), save: async (date) => calls.push(date) })
		expect(calls).toEqual(['2026-01-02'])
		expect(readDraft(draftKey('u', '2026-01-01', 'a'), storage).content).toBe('typing in a')
	})

	it('sends a copy and drops the original with it', async () => {
		const storage = memory()
		writeDraft(draftKey('u', '2026-01-01', 'a'), { ...draft('left', 'v1'), at: 1 }, storage)
		await claimDraft('u', '2026-01-01', { storage, tab: 'b', tabs: async () => new Set() })
		const calls = []
		await syncDrafts({ uid: 'u', storage, tab: 'b', tabs: async () => new Set(), save: async (date) => calls.push(date) })
		expect(calls).toEqual(['2026-01-01'])
		expect(listDrafts('u', storage)).toEqual([])
	})

	it('leaves the open day to the editor', async () => {
		openDay.date = '2026-01-01'
		const storage = store(['2026-01-01', draft('a', '')])
		const result = await syncDrafts({ uid: 'u', storage, save: async () => null })
		openDay.date = null
		expect(result.saved).toEqual([])
	})
})

describe('a question nobody answered', () => {
	const bare = appendQuestions('', ['A?'])
	const asked = (base) => ({ ...draft(bare, base), prompts: ['A?'] })

	it('is dropped when the server has nothing of the day', async () => {
		const storage = memory()
		writeDraft(draftKey('u', '2026-01-02'), asked(''), storage)
		const calls = []
		await syncDrafts({ uid: 'u', storage, save: async (...args) => calls.push(args) })
		expect(calls).toEqual([])
		expect(draftDates('u', storage)).toEqual([])
		expect(resolveDraft(asked(''), entry('written elsewhere', 'v1'))).toBe('discard')
	})

	it('empties an entry whose answers were removed', async () => {
		const storage = memory()
		writeDraft(draftKey('u', '2026-01-02'), asked('v1'), storage)
		const sent = []
		await syncDrafts({ uid: 'u', storage, save: async (date, payload) => sent.push(payload) })
		expect(sent.map((p) => [p.content, p.base])).toEqual([['', 'v1']])
		expect(draftDates('u', storage)).toEqual([])
	})

	it('is sent like any text when the app did not put it there', async () => {
		const storage = memory()
		writeDraft(draftKey('u', '2026-01-02'), draft(bare, ''), storage)
		const sent = []
		await syncDrafts({ uid: 'u', storage, save: async (date, payload) => sent.push(payload) })
		expect(sent.map((p) => p.content)).toEqual([bare])
	})

	it('tells versions apart that differ only in the notes', () => {
		const noted = { content: bare, mood: 4, prompts: ['A?'] }
		const typed = { content: bare, mood: 4, prompts: [] }
		expect(sameEntry(noted, typed)).toBe(false)
		expect(sameEntry({ content: '', prompts: ['A?'] }, null)).toBe(true)
		expect(resolveDraft({ ...noted, mood: null, base: 'v1' }, { ...typed, version: 'v2' })).toBe('conflict')
		expect(combineEntries(typed, noted, () => '').prompts).toBeUndefined()
	})

	it('keeps the notes of both versions of a day', () => {
		const theirs = { content: appendQuestions('', ['A?']), prompts: ['A?'] }
		const mine = { content: appendQuestions('', ['B?']), prompts: ['B?'] }
		expect(combineEntries(theirs, mine, () => '').prompts).toEqual(['A?', 'B?'])
		expect(combineEntries(theirs, theirs, () => '').prompts).toEqual(['A?'])
	})
})
