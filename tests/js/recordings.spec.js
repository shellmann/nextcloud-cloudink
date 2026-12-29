import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addAttachment } from '../../src/api.js'
import { useRecordingsStore } from '../../src/stores/recordings.js'

const kept = new Map()
let storageWorks = true
let removeFails = false

vi.mock('@nextcloud/auth', () => ({ getCurrentUser: () => ({ uid: 'anna' }) }))
vi.mock('../../src/api.js', () => ({ addAttachment: vi.fn() }))
vi.mock('../../src/utils/recordingStorage.js', () => {
	const check = async () => {
		if (!storageWorks) {
			throw new Error('no storage')
		}
	}
	return {
		storage: {
			all: async () => (await check(), [...kept.values()]),
			get: async (id) => (await check(), kept.get(id)),
			put: async (record) => (await check(), kept.set(record.id, record)),
			remove: async (id) => {
				await check()
				if (removeFails) {
					throw new Error('cannot delete')
				}
				return kept.delete(id)
			},
		},
	}
})

const audio = () => new Blob(['x'], { type: 'audio/webm' })

describe('recordings', () => {
	beforeEach(() => {
		// What the last test blocked works again
		vi.restoreAllMocks()
		setActivePinia(createPinia())
		kept.clear()
		storageWorks = true
		removeFails = false
		window.localStorage.clear()
		vi.mocked(addAttachment).mockReset()
		vi.spyOn(console, 'error').mockImplementation(() => {})
	})

	it('removes a recording only once the server has it', async () => {
		vi.mocked(addAttachment).mockResolvedValue([{ id: 1 }])
		const store = useRecordingsStore()
		expect(await store.add('2026-12-21', 'a.webm', audio())).toBe('sent')
		expect(store.items).toHaveLength(0)
		expect(kept.size).toBe(0)
		expect(store.uploaded).toEqual({ date: '2026-12-21', files: [{ id: 1 }] })
	})

	it('keeps a failed upload and sends it on the next visit', async () => {
		vi.mocked(addAttachment).mockRejectedValue(new Error('offline'))
		const store = useRecordingsStore()
		expect(await store.add('2026-12-21', 'a.webm', audio())).toBe('failed')
		expect(kept.size).toBe(1)
		expect(store.unsaved).toBe(false)

		setActivePinia(createPinia())
		vi.mocked(addAttachment).mockResolvedValue([])
		const later = useRecordingsStore()
		await later.load()
		expect(later.items.map((i) => i.date)).toEqual(['2026-12-21'])
		expect(await later.sendAll()).toEqual([])
		expect(kept.size).toBe(0)
	})

	it('holds on to the recording without browser storage and says so', async () => {
		storageWorks = false
		vi.mocked(addAttachment).mockRejectedValue(new Error('offline'))
		const store = useRecordingsStore()
		await store.add('2026-12-21', 'a.webm', audio())
		expect(store.items).toHaveLength(1)
		expect(store.unsaved).toBe(true)
	})

	it('does not send the same recording twice at once', async () => {
		let finish
		vi.mocked(addAttachment).mockReturnValue(new Promise((resolve) => { finish = resolve }))
		const store = useRecordingsStore()
		const first = store.add('2026-12-21', 'a.webm', audio())
		await vi.waitFor(() => expect(addAttachment).toHaveBeenCalledTimes(1))
		expect(await store.send(store.items[0].id)).toBe('busy')
		finish([])
		expect(await first).toBe('sent')
		expect(addAttachment).toHaveBeenCalledTimes(1)
	})

	it('counts a stopped recording as unsaved until the browser hands it over', () => {
		const store = useRecordingsStore()
		store.closing++
		expect(store.unsaved).toBe(true)
		store.closing--
		expect(store.unsaved).toBe(false)
	})

	it('forgets a discarded recording', async () => {
		vi.mocked(addAttachment).mockRejectedValue(new Error('offline'))
		const store = useRecordingsStore()
		await store.add('2026-12-21', 'a.webm', audio())
		await store.discard(store.items[0].id)
		expect(store.items).toHaveLength(0)
		expect(kept.size).toBe(0)
	})

	it('never sends a discarded one that the browser cannot delete, also not on a later visit', async () => {
		vi.mocked(addAttachment).mockRejectedValue(new Error('offline'))
		const store = useRecordingsStore()
		await store.add('2026-12-21', 'a.webm', audio())
		removeFails = true
		expect(await store.discard(store.items[0].id)).toBe('kept')
		expect(store.items).toHaveLength(1)
		vi.mocked(addAttachment).mockReset().mockResolvedValue([])
		expect(await store.sendAll()).toEqual([])

		setActivePinia(createPinia())
		const later = useRecordingsStore()
		await later.load()
		expect(await later.sendAll()).toEqual([])
		expect(addAttachment).not.toHaveBeenCalled()
		expect(later.items.map((item) => item.discarded)).toEqual([true])

		removeFails = false
		expect(await later.discard(later.items[0].id)).toBe('gone')
		expect(kept.size).toBe(0)
	})

	it('does not send one twice that the browser cannot delete afterwards', async () => {
		vi.mocked(addAttachment).mockResolvedValue([])
		removeFails = true
		const store = useRecordingsStore()
		expect(await store.add('2026-12-21', 'a.webm', audio())).toBe('sent')

		setActivePinia(createPinia())
		const later = useRecordingsStore()
		await later.load()
		await later.sendAll()
		expect(later.items).toHaveLength(0)
		expect(addAttachment).toHaveBeenCalledTimes(1)
	})

	it('does not send one a stale tab holds after another tab discarded it', async () => {
		vi.mocked(addAttachment).mockRejectedValue(new Error('offline'))
		const stale = useRecordingsStore()
		await stale.add('2026-12-21', 'a.webm', audio())
		setActivePinia(createPinia())
		const other = useRecordingsStore()
		await other.load()
		expect(await other.discard(other.items[0].id)).toBe('gone')

		vi.mocked(addAttachment).mockReset().mockResolvedValue([])
		// also when the stale tab cannot read the storage
		storageWorks = false
		await stale.sendAll()
		expect(addAttachment).not.toHaveBeenCalled()
		expect(stale.items.map((item) => item.discarded)).toEqual([true])
	})

	it('waits while the browser cannot say whether a recording is still wanted', async () => {
		vi.mocked(addAttachment).mockRejectedValue(new Error('offline'))
		const store = useRecordingsStore()
		await store.add('2026-12-21', 'a.webm', audio())
		vi.mocked(addAttachment).mockReset().mockResolvedValue([])
		storageWorks = false
		await store.sendAll()
		expect(addAttachment).not.toHaveBeenCalled()
		expect(store.items).toHaveLength(1)
	})

	it('names a recording when sending it, so that the server stores it once', async () => {
		vi.mocked(addAttachment).mockResolvedValue([])
		await useRecordingsStore().add('2026-12-21', 'a.webm', audio())
		expect(vi.mocked(addAttachment).mock.calls[0][3]).toMatch(/^\d+-[a-z0-9]+$/)
	})

	it('knows a discarded one by the recording itself when the notes cannot be read', async () => {
		vi.mocked(addAttachment).mockRejectedValue(new Error('offline'))
		const store = useRecordingsStore()
		await store.add('2026-12-21', 'a.webm', audio())
		removeFails = true
		expect(await store.discard(store.items[0].id)).toBe('kept')

		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
		setActivePinia(createPinia())
		vi.mocked(addAttachment).mockReset().mockResolvedValue([])
		const later = useRecordingsStore()
		await later.load()
		expect(await later.sendAll()).toEqual([])
		expect(addAttachment).not.toHaveBeenCalled()
		expect(later.items.map((item) => item.discarded)).toEqual([true])
		// the audio is gone although the entry could not be deleted
		expect([...kept.values()].map((record) => record.blob)).toEqual([undefined])
	})

	it('leaves an older recording to the user when the notes cannot be read', async () => {
		vi.mocked(addAttachment).mockRejectedValue(new Error('offline'))
		await useRecordingsStore().add('2026-12-21', 'a.webm', audio())

		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
		setActivePinia(createPinia())
		vi.mocked(addAttachment).mockReset().mockResolvedValue([])
		const later = useRecordingsStore()
		await later.load()
		expect((await later.sendAll()).map((item) => item.name)).toEqual(['a.webm'])
		expect(addAttachment).not.toHaveBeenCalled()

		expect(await later.send(later.items[0].id, true)).toBe('sent')
		expect(addAttachment).toHaveBeenCalledTimes(1)
	})

	it('sends a fresh recording also without the notes', async () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
		vi.mocked(addAttachment).mockResolvedValue([])
		expect(await useRecordingsStore().add('2026-12-21', 'a.webm', audio())).toBe('sent')
	})

	it('does not send by itself what another tab discarded with nothing but a note to show', async () => {
		vi.mocked(addAttachment).mockRejectedValue(new Error('offline'))
		const first = useRecordingsStore()
		await first.add('2026-12-21', 'a.webm', audio())

		setActivePinia(createPinia())
		const other = useRecordingsStore()
		await other.load()
		// neither deleted nor marked: only the note is written
		removeFails = true
		vi.spyOn(kept, 'set').mockImplementation(() => { throw new Error('read only') })
		expect(await other.discard(other.items[0].id)).toBe('kept')

		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
		vi.mocked(addAttachment).mockReset().mockResolvedValue([])
		expect((await first.sendAll()).map((item) => item.name)).toEqual(['a.webm'])
		expect(addAttachment).not.toHaveBeenCalled()
	})
})
