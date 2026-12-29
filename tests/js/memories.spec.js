import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchAttachments, fetchDayPhotos, fetchJournal, fetchMemoriesDay, fetchMemoriesDays, fetchMemoriesFiles, fetchPhotos } from '../../src/api.js'
import { dayId, earlierYears, readDays, readPhotos } from '../../src/utils/memories.js'
import { allPhotos, earlierPhotos, journalPages, takenPhotos } from '../../src/utils/photos.js'

vi.mock('../../src/api.js', () => ({
	fetchAttachments: vi.fn(),
	fetchDayPhotos: vi.fn(),
	fetchJournal: vi.fn(),
	fetchMemoriesDay: vi.fn(),
	fetchMemoriesDays: vi.fn(),
	fetchMemoriesFiles: vi.fn(),
	fetchPhotos: vi.fn(),
}))

const file = (fileid, date, extra = {}) => ({ fileid, dayid: dayId(date), epoch: fileid, basename: `${fileid}.jpg`, mimetype: 'image/jpeg', ...extra })
const ids = (photos) => photos.map((photo) => photo.id)

// What Memories has: date to files
function library(days) {
	vi.mocked(fetchMemoriesDays).mockResolvedValue(Object.entries(days).map(([date, files]) => ({ dayid: dayId(date), count: files.length })))
	vi.mocked(fetchMemoriesDay).mockImplementation(async (day) => Object.entries(days).find(([date]) => dayId(date) === day)?.[1].slice(0, 50) ?? [])
}

const photosOf = (date, count) => Array.from({ length: count }, (_, i) => file(i + 1, date))

describe('days of Memories', () => {
	it('counts from 1970 by the calendar date', () => {
		expect(dayId('1970-01-02')).toBe(1)
		expect(dayId('2026-12-21')).toBe(20808)
	})

	it('looks at 29 February in leap years only', () => {
		expect(earlierYears('2028-02-29').slice(0, 2)).toEqual(['2024-02-29', '2020-02-29'])
		expect(earlierYears('2026-12-21')).toHaveLength(20)
	})

	it('leaves videos out', () => {
		expect(ids(readPhotos([file(1, '2025-12-21'), file(2, '2025-12-21', { mimetype: 'video/mp4' })], dayId('2025-12-21')))).toEqual([1])
	})

	it('refuses an answer it does not understand instead of reading "no photos"', () => {
		const day = dayId('2025-12-21')
		const renamed = [{ id: 1, day, type: 'image/jpeg' }]
		expect(() => readPhotos(renamed, day)).toThrow()
		expect(() => readPhotos({ files: [] }, day)).toThrow()
		expect(() => readPhotos([file(1, '2024-12-21')], day)).toThrow()
		expect(() => readDays([{ day: 1, total: 2 }])).toThrow()
		expect(readDays([])).toEqual(new Map())
	})
})

describe('where photos come from', () => {
	beforeEach(() => {
		vi.mocked(fetchMemoriesDays).mockReset()
		vi.mocked(fetchMemoriesDay).mockReset()
		vi.mocked(fetchPhotos).mockReset().mockResolvedValue([])
		vi.mocked(fetchDayPhotos).mockReset().mockResolvedValue({ photos: [{ id: 9, name: '9.jpg' }], more: 0 })
		vi.mocked(fetchAttachments).mockReset().mockResolvedValue([])
		vi.spyOn(console, 'error').mockImplementation(() => {})
	})

	it('asks only for the days Memories has files for', async () => {
		library({ '2025-12-21': photosOf('2025-12-21', 2), '2020-12-21': photosOf('2020-12-21', 1), '2025-07-01': photosOf('2025-07-01', 1) })
		const { days } = await earlierPhotos('2026-12-21', true)
		expect(days.map((day) => day.date)).toEqual(['2025-12-21', '2020-12-21'])
		expect(fetchMemoriesDay).toHaveBeenCalledTimes(2)
	})

	it('counts what was not fetched', async () => {
		library({ '2025-12-21': photosOf('2025-12-21', 300) })
		const { days } = await earlierPhotos('2026-12-21', true)
		expect(days[0].photos).toHaveLength(8)
		expect(days[0].more).toBe(292)
	})

	it('searches the photo folder when Memories cannot answer, and says so', async () => {
		vi.mocked(fetchMemoriesDays).mockRejectedValue(new Error('no folder set up'))
		vi.mocked(fetchMemoriesDay).mockRejectedValue(new Error('no folder set up'))
		expect((await earlierPhotos('2026-12-21', true)).failed).toBe(true)
		expect(fetchPhotos).toHaveBeenCalledWith('2026-12-21')
		expect(await takenPhotos('2026-12-21', true)).toMatchObject({ photos: [{ id: 9, name: '9.jpg' }], failed: true })
	})

	it('says nothing when no folder has been chosen in Memories yet', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
		const notSetUp = { response: { status: 404, data: { message: 'Not found (Timeline root folder not found: /someone/files/_empty_)' } } }
		vi.mocked(fetchMemoriesDays).mockRejectedValue(notSetUp)
		vi.mocked(fetchMemoriesDay).mockRejectedValue(notSetUp)
		vi.mocked(fetchPhotos).mockResolvedValue([])
		vi.mocked(fetchDayPhotos).mockResolvedValue({ photos: [{ id: 9, name: '9.jpg' }], more: 0 })
		vi.mocked(fetchJournal).mockResolvedValue({ days: [] })
		expect((await earlierPhotos('2026-12-21', true)).failed).toBe(false)
		expect(await takenPhotos('2026-12-21', true)).toMatchObject({ photos: [{ id: 9, name: '9.jpg' }], failed: false })
		expect((await journalPages(true)({ before: '' })).failed).toBe(false)
		expect(logged).not.toHaveBeenCalled()
	})

	it.each(['Gone', '_empty_photos', 'Photos/_empty_'])('says so when the chosen folder "%s" is gone', async (folder) => {
		vi.spyOn(console, 'error').mockImplementation(() => {})
		vi.mocked(fetchMemoriesDay).mockRejectedValue({ response: { status: 404, data: { message: `Not found (Timeline root folder not found: /someone/files/${folder})` } } })
		vi.mocked(fetchDayPhotos).mockResolvedValue({ photos: [], more: 0 })
		expect((await takenPhotos('2026-12-21', true)).failed).toBe(true)
	})

	it('searches the photo folder when Memories answers in another form', async () => {
		vi.mocked(fetchMemoriesDays).mockResolvedValue([{ id: dayId('2025-12-21'), files: 3 }])
		vi.mocked(fetchMemoriesDay).mockResolvedValue([{ id: 1 }])
		expect((await earlierPhotos('2026-12-21', true)).failed).toBe(true)
		expect((await takenPhotos('2026-12-21', true)).failed).toBe(true)
		expect(fetchDayPhotos).toHaveBeenCalled()
	})

	it('does not ask Memories when it is switched off', async () => {
		expect((await earlierPhotos('2026-12-21', false)).failed).toBe(false)
		await takenPhotos('2026-12-21', false)
		expect(fetchMemoriesDays).not.toHaveBeenCalled()
		expect(fetchMemoriesDay).not.toHaveBeenCalled()
	})

	it('keeps the photos of Memories when the attached ones cannot be listed', async () => {
		library({ '2025-12-21': photosOf('2025-12-21', 2), '2026-12-21': photosOf('2026-12-21', 2) })
		vi.mocked(fetchPhotos).mockRejectedValue(new Error('503'))
		vi.mocked(fetchAttachments).mockRejectedValue(new Error('503'))
		expect((await earlierPhotos('2026-12-21', true)).days).toHaveLength(1)
		expect((await takenPhotos('2026-12-21', true)).photos).toHaveLength(2)
	})

	it('shows the ninth photo when the first eight are attached', async () => {
		library({ '2025-12-21': photosOf('2025-12-21', 9), '2026-12-21': photosOf('2026-12-21', 9) })
		const attached = photosOf('2025-12-21', 8).map((f) => ({ id: f.fileid, name: f.basename }))
		vi.mocked(fetchPhotos).mockResolvedValue([{ date: '2025-12-21', photos: attached, more: 0 }])
		vi.mocked(fetchAttachments).mockResolvedValue(attached)
		const { days } = await earlierPhotos('2026-12-21', true)
		expect(ids(days[0].photos)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
		expect(days[0].more).toBe(0)
		expect(ids((await takenPhotos('2026-12-21', true)).photos)).toEqual([9])
	})
})

describe('journal pages with Memories', () => {
	const day = (date, photos = [], more = 0) => ({ date, photos, more })
	const attached = (id) => ({ id, name: `${id}.jpg` })

	beforeEach(() => {
		vi.resetAllMocks()
		vi.spyOn(console, 'error').mockImplementation(() => {})
		library({ '2026-12-21': photosOf('2026-12-21', 10) })
		vi.mocked(fetchMemoriesFiles).mockResolvedValue(photosOf('2026-12-21', 10))
		vi.mocked(fetchJournal).mockResolvedValue({ days: [day('2026-12-21', [attached(2)]), day('2026-12-20')], next: '2026-12-20' })
	})

	it('adds its photos behind the attached ones and counts the rest', async () => {
		const { days, next } = await journalPages(true)({ before: '' })
		expect(ids(days[0].photos)).toEqual([2, 1, 3, 4, 5, 6, 7, 8])
		expect(days[0].more).toBe(2)
		expect(days[1].photos).toEqual([])
		expect(next).toBe('2026-12-20')
		expect(fetchJournal).toHaveBeenCalledWith({ before: '', folder: false })
		expect(fetchMemoriesFiles).toHaveBeenCalledWith([dayId('2026-12-21')])
	})

	it('asks for the list of days only once', async () => {
		const page = journalPages(true)
		await page({ before: '' })
		await page({ before: '2026-12-20' })
		expect(fetchMemoriesDays).toHaveBeenCalledTimes(1)
	})

	it('searches the photo folder when Memories cannot answer', async () => {
		vi.mocked(fetchMemoriesFiles).mockResolvedValue({ error: 'no' })
		await journalPages(true)({ before: '' })
		expect(fetchJournal).toHaveBeenLastCalledWith({ before: '' })
	})

	it('says when the photos are not from Memories, and asks it again next time', async () => {
		vi.mocked(fetchMemoriesDays).mockRejectedValueOnce(new Error('down'))
		const page = journalPages(true)
		expect((await page({ before: '' })).failed).toBe(true)
		expect((await page({ before: '' })).failed).toBeUndefined()
	})

	it('leaves Memories alone when it is switched off', async () => {
		await journalPages(false)({ before: '' })
		expect(fetchMemoriesDays).not.toHaveBeenCalled()
		expect(fetchJournal).toHaveBeenCalledWith({ before: '' })
	})
})

describe('every photo of a day', () => {
	beforeEach(() => {
		vi.mocked(fetchMemoriesDays).mockReset()
		vi.mocked(fetchMemoriesDay).mockReset()
		vi.mocked(fetchDayPhotos).mockReset()
		vi.mocked(fetchAttachments).mockReset().mockResolvedValue([{ id: 100, name: 'own.jpg', kind: 'image' }, { id: 101, name: 'note.webm', kind: 'audio' }])
		vi.spyOn(console, 'error').mockImplementation(() => {})
	})

	it('adds the rest behind the ones already shown, each once', async () => {
		library({ '2025-12-21': photosOf('2025-12-21', 11) })
		const shown = [{ id: 100, name: 'own.jpg' }, { id: 1, name: '1.jpg' }]
		const { photos, truncated } = await allPhotos('2025-12-21', shown, true)
		expect(ids(photos)).toEqual([100, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
		expect(truncated).toBe(false)
	})

	it('asks the photo folder for all of them without Memories', async () => {
		vi.mocked(fetchDayPhotos).mockResolvedValue({ photos: photosOf('2025-12-21', 11).map((f) => ({ id: f.fileid, name: f.basename })), more: 0 })
		const { photos } = await allPhotos('2025-12-21', [], false)
		expect(photos).toHaveLength(12)
		expect(fetchDayPhotos).toHaveBeenCalledWith('2025-12-21', { all: true })
	})
})
