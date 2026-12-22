import { describe, expect, it } from 'vitest'
import { addDays, isValidIso, monthGrid, partOfDay, todayIso, yearsBetween } from '../../src/utils/dates.js'

describe('dates', () => {
	it('formats today in local time', () => {
		expect(todayIso(new Date(2026, 11, 21, 23, 59))).toBe('2026-12-21')
	})

	it('adds days across month and year ends', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
		expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
	})

	it('accepts only real dates', () => {
		expect(isValidIso('2026-12-21')).toBe(true)
		expect(isValidIso('2026-02-30')).toBe(false)
		expect(isValidIso('2026-1-5')).toBe(false)
		expect(isValidIso('../etc')).toBe(false)
		expect(isValidIso(undefined)).toBe(false)
	})

	it('counts years between same-day dates', () => {
		expect(yearsBetween('2024-12-21', '2026-12-21')).toBe(2)
	})

	it('picks the part of the day', () => {
		expect(partOfDay(4)).toBe('night')
		expect(partOfDay(5)).toBe('morning')
		expect(partOfDay(12)).toBe('day')
		expect(partOfDay(18)).toBe('evening')
		expect(partOfDay(23)).toBe('night')
	})

	it('builds a month grid starting on the given weekday', () => {
		// December 2026 starts on a Tuesday
		const monday = monthGrid(2026, 12, 1)
		expect(monday.slice(0, 2)).toEqual([null, '2026-12-01'])
		expect(monday.length % 7).toBe(0)
		expect(monday.filter(Boolean)).toHaveLength(31)
		const sunday = monthGrid(2026, 12, 0)
		expect(sunday.slice(0, 3)).toEqual([null, null, '2026-12-01'])
	})
})
