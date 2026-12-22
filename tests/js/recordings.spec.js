import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addAttachment } from '../../src/api.js'
import { useRecordingsStore } from '../../src/stores/recordings.js'

const kept = new Map()
let storageWorks = true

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
			remove: async (id) => (await check(), kept.delete(id)),
		},
	}
})

const audio = () => new Blob(['x'], { type: 'audio/webm' })

describe('recordings', () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		kept.clear()
		storageWorks = true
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
})
