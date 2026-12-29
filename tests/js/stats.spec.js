import { describe, expect, it } from 'vitest'
import { activityStats, daySeries, moodTotals, moodWords, periodSeries, weatherStats, weekdayDeviation } from '../../src/utils/stats.js'

const day = (date, mood, moodWord = null) => ({ date, mood, moodWord })

describe('daySeries', () => {
	it('has one point per day and averages the last 7 days', () => {
		const series = daySeries([day('2026-12-14', 1), day('2026-12-15', 3), day('2026-12-21', 5)], '2026-12-21', 8)
		expect(series.map((p) => p.date)[0]).toBe('2026-12-14')
		expect(series[0]).toMatchObject({ value: 1, average: 1 })
		expect(series[2]).toMatchObject({ value: null, average: 2 })
		// 15th and 21st are in the window of the 21st, the 14th is not
		expect(series[7]).toMatchObject({ value: 5, average: 4 })
	})

	it('has no average without any mood in the window', () => {
		expect(daySeries([], '2026-12-21', 3).every((p) => p.average === null)).toBe(true)
	})
})

describe('periodSeries', () => {
	const moods = [day('2026-12-20', 2), day('2026-12-21', 4), day('2026-12-22', 5), day('2026-10-05', 3)]

	it('groups by week, starting on Monday', () => {
		expect(periodSeries(moods, '2026-12-22', 'week', 2)).toEqual([
			{ date: '2026-12-14', value: 2, count: 1 },
			{ date: '2026-12-21', value: 4.5, count: 2 },
		])
	})

	it('starts the week on Sunday where the locale does', () => {
		// 2026-12-20 is a Sunday
		expect(periodSeries(moods, '2026-12-22', 'week', 2, 0)).toEqual([
			{ date: '2026-12-13', value: null, count: 0 },
			{ date: '2026-12-20', value: 11 / 3, count: 3 },
		])
	})

	it('groups by month and keeps empty months', () => {
		expect(periodSeries(moods, '2026-12-22', 'month', 3).map((p) => [p.date, p.count])).toEqual([
			['2026-10-01', 1],
			['2026-11-01', 0],
			['2026-12-01', 3],
		])
	})
})

describe('moodTotals', () => {
	it('counts days with a mood and the share of good ones', () => {
		expect(moodTotals([day('2026-12-20', 2), day('2026-12-21', 4), day('2026-12-19', null, 'x')]))
			.toEqual({ count: 2, average: 3, goodShare: 0.5 })
		expect(moodTotals([]).goodShare).toBeNull()
	})
})

describe('weekdayDeviation', () => {
	it('compares each weekday with the overall average', () => {
		// 2026-12-20 is a Sunday, 2026-12-21 a Monday
		const result = weekdayDeviation([day('2026-12-20', 5), day('2026-12-21', 1)])
		expect(result[0]).toEqual({ weekday: 0, deviation: -2, count: 1 })
		expect(result[6]).toEqual({ weekday: 6, deviation: 2, count: 1 })
		expect(result[2]).toEqual({ weekday: 2, deviation: null, count: 0 })
	})
})

describe('moodWords', () => {
	it('splits good and hard days, ignoring case', () => {
		const result = moodWords([
			day('2026-12-19', 5, 'calm'),
			day('2026-12-20', 4, 'Calm'),
			day('2026-12-21', 1, 'blasé'),
			day('2026-12-18', 3, 'okay'),
		])
		expect(result.good).toEqual([{ word: 'Calm', count: 2, dates: ['2026-12-20', '2026-12-19'] }])
		expect(result.hard.map((w) => w.word)).toEqual(['blasé'])
	})
})

describe('activityStats', () => {
	const day = (mood, ...activities) => ({ mood, activities })

	it('compares days with and without, from three days on', () => {
		const rows = activityStats([day(5, 'sport'), day(4, 'sport'), day(4, 'sport', 'work'), day(2), day(null, 'work')])
		expect(rows.map((r) => r.id)).toEqual(['sport', 'work'])
		expect(rows[0].days).toBe(3)
		expect(rows[0].difference).toBeCloseTo(13 / 3 - 2)
		expect(rows[1]).toMatchObject({ days: 2, average: 4, difference: null })
	})
})

describe('mood and weather', () => {
	const days = (count, mood, code) => Array.from({ length: count }, (_, i) => ({ date: `2026-01-${i + 1}`, mood, weather: { code } }))

	it('compares each kind of weather with all days that have weather', () => {
		const result = weatherStats([...days(5, 5, 0), ...days(5, 3, 61), ...days(5, 1, null), { date: '2026-02-01', mood: 1, weather: null }])
		expect(result).toEqual([
			{ id: 'sunny', days: 5, average: 5, difference: 1 },
			{ id: 'rain', days: 5, average: 3, difference: -1 },
		])
	})

	it('leaves out a kind with fewer than five days, and days without mood', () => {
		expect(weatherStats([...days(4, 5, 71), ...days(6, null, 3)])).toEqual([])
	})
})
