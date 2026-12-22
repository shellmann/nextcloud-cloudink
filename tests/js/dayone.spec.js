import { describe, expect, it, vi } from 'vitest'
import { weekOf } from '../../src/utils/dates.js'
import { byMonth, isMonth, monthAfter } from '../../src/utils/journal.js'
import { currentPosition, pickerStart } from '../../src/utils/places.js'
import { dailyQuestion, questions } from '../../src/utils/questions.js'
import { cluster } from '../../src/utils/clusters.js'

describe('weekOf', () => {
	it('starts on the first day of the week', () => {
		// 2026-12-22 is a Tuesday
		expect(weekOf('2026-12-22', 1)[0]).toBe('2026-12-21')
		expect(weekOf('2026-12-22', 0)[0]).toBe('2026-12-20')
		expect(weekOf('2026-12-21', 1)[6]).toBe('2026-12-27')
	})

	it('crosses the end of a year', () => {
		expect(weekOf('2027-01-01', 1)).toContain('2026-12-28')
		expect(weekOf('2027-01-01', 1)).toHaveLength(7)
	})
})

describe('dailyQuestion', () => {
	it('stays for a day and changes with the next', () => {
		expect(dailyQuestion('2026-12-22')).toBe(dailyQuestion('2026-12-22'))
		expect(dailyQuestion('2026-12-23')).not.toBe(dailyQuestion('2026-12-22'))
	})

	it('gives every question before repeating', () => {
		const seen = new Set(questions().map((_, skip) => dailyQuestion('2026-12-22', skip)))
		expect(seen.size).toBe(questions().length)
	})
})

describe('byMonth', () => {
	it('groups days that are in order', () => {
		const months = byMonth([{ date: '2026-12-02' }, { date: '2026-12-01' }, { date: '2026-11-30' }])
		expect(months.map((m) => [m.month, m.days.length])).toEqual([['2026-12', 2], ['2026-11', 1]])
	})
})

describe('pickerStart', () => {
	it('opens on the day, else on the newest place, else far away', () => {
		const places = [{ date: '2026-12-01', lat: 1, lon: 2 }, { date: '2026-12-09', lat: 3, lon: 4 }]
		expect(pickerStart({ lat: 50, lon: 8 }, places)).toEqual({ center: [50, 8], zoom: 15 })
		expect(pickerStart(null, places)).toEqual({ center: [3, 4], zoom: 12 })
		expect(pickerStart(null, []).zoom).toBeLessThan(8)
	})
})

describe('currentPosition', () => {
	it('rounds to about a metre, and fails when the browser says no', async () => {
		const getCurrentPosition = vi.fn((ok) => ok({ coords: { latitude: 52.123456789, longitude: 13.000004 } }))
		vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } })
		await expect(currentPosition()).resolves.toEqual({ lat: 52.12346, lon: 13 })
		getCurrentPosition.mockImplementation((ok, fail) => fail(new Error('denied')))
		await expect(currentPosition()).rejects.toThrow('denied')
		vi.unstubAllGlobals()
	})
})

describe('grouping the points of the map', () => {
	it('joins points that would overlap and keeps far ones apart', () => {
		expect(cluster([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 10, y: 5 }], 44)).toEqual([[0, 2], [1]])
	})

	it('has nothing to group without points', () => {
		expect(cluster([], 44)).toEqual([])
	})
})

describe('jumping to a month', () => {
	it('starts with the days before the following month', () => {
		expect(monthAfter('2025-12')).toBe('2026-01-01')
		expect(monthAfter('2026-02')).toBe('2026-03-01')
	})

	it('takes only a month from the address', () => {
		expect(isMonth('2025-04')).toBe(true)
		expect(['2025-13', '2025-4', 'x', undefined, ['2025-04']].some(isMonth)).toBe(false)
	})
})
