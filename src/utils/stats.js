// Pure calculations for the statistics page. A mood entry is
// { date: 'YYYY-MM-DD', mood: 1..5 | null, moodWord: string | null }.
import { addDays, fromIso, toIso } from './dates.js'

const AVERAGE_DAYS = 7

const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

const byDate = (moods) => new Map(moods.filter((m) => m.mood).map((m) => [m.date, m.mood]))

/**
 * One point per day with the average of the 7 days ending on it.
 *
 * @param {object[]} moods mood entries
 * @param {string} today last day shown
 * @param {number} days number of days shown
 * @return {Array<{date: string, value: number|null, average: number|null}>}
 */
export function daySeries(moods, today, days) {
	const map = byDate(moods)
	return Array.from({ length: days }, (_, i) => {
		const date = addDays(today, i - days + 1)
		const window = Array.from({ length: AVERAGE_DAYS }, (__, k) => map.get(addDays(date, -k))).filter(Boolean)
		return { date, value: map.get(date) ?? null, average: mean(window) }
	})
}

/**
 * First day of the week or month of a date
 *
 * @param {string} iso 'YYYY-MM-DD'
 * @param {'week'|'month'} unit period
 * @param {number} firstDay of a week: 0 = Sunday, 1 = Monday, …
 * @return {string}
 */
function periodStart(iso, unit, firstDay) {
	const date = fromIso(iso)
	if (unit === 'month') {
		return toIso(new Date(date.getFullYear(), date.getMonth(), 1))
	}
	return addDays(iso, -((date.getDay() - firstDay + 7) % 7))
}

/**
 * Average mood per week or month, oldest first, ending with the current one.
 *
 * @param {object[]} moods mood entries
 * @param {string} today a day of the last period
 * @param {'week'|'month'} unit period
 * @param {number} count number of periods
 * @param {number} [firstDay] of a week: 0 = Sunday, 1 = Monday, …
 * @return {Array<{date: string, value: number|null, count: number}>}
 */
export function periodSeries(moods, today, unit, count, firstDay = 1) {
	const groups = new Map()
	for (const [date, mood] of byDate(moods)) {
		const start = periodStart(date, unit, firstDay)
		groups.set(start, [...(groups.get(start) ?? []), mood])
	}
	const starts = [periodStart(today, unit, firstDay)]
	while (starts.length < count) {
		starts.unshift(periodStart(addDays(starts[0], -1), unit, firstDay))
	}
	return starts.map((date) => {
		const values = groups.get(date) ?? []
		return { date, value: mean(values), count: values.length }
	})
}

/**
 * @param {object[]} moods mood entries
 * @return {{count: number, average: number|null, goodShare: number|null}} goodShare: days with mood 4 or 5, 0..1
 */
export function moodTotals(moods) {
	const values = [...byDate(moods).values()]
	return {
		count: values.length,
		average: mean(values),
		goodShare: values.length ? values.filter((v) => v >= 4).length / values.length : null,
	}
}

/**
 * How each weekday differs from the overall average.
 *
 * @param {object[]} moods mood entries
 * @return {Array<{weekday: number, deviation: number|null, count: number}>} Monday (0) to Sunday (6)
 */
export function weekdayDeviation(moods) {
	const map = byDate(moods)
	const overall = mean([...map.values()])
	const days = Array.from({ length: 7 }, () => [])
	for (const [date, mood] of map) {
		days[(fromIso(date).getDay() + 6) % 7].push(mood)
	}
	return days.map((values, weekday) => ({
		weekday,
		deviation: values.length ? mean(values) - overall : null,
		count: values.length,
	}))
}

/**
 * Most frequent mood words of good (4, 5) and hard (1, 2) days.
 *
 * @param {object[]} moods mood entries
 * @param {number} limit words per list
 * @return {{good: object[], hard: object[]}} items: {word, count, dates}, dates newest first
 */
export function moodWords(moods, limit = 10) {
	const collect = (test) => {
		const words = new Map()
		for (const entry of [...moods].sort((a, b) => b.date.localeCompare(a.date))) {
			const word = entry.moodWord?.trim()
			if (!word || !entry.mood || !test(entry.mood)) {
				continue
			}
			// "Froh" and "froh" are one word; the newest spelling is shown
			const key = word.toLocaleLowerCase()
			const item = words.get(key) ?? { word, count: 0, dates: [] }
			item.count++
			item.dates.push(entry.date)
			words.set(key, item)
		}
		return [...words.values()]
			.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
			.slice(0, limit)
	}
	return { good: collect((m) => m >= 4), hard: collect((m) => m <= 2) }
}

// One or two days say nothing about an activity
const MIN_RATED = 3

/**
 * For each activity: on how many days, and how the mood of those days differs
 * from the days without it (from three rated days on). Best first.
 *
 * @param {object[]} moods mood entries, with activities
 * @return {Array<{id: string, days: number, average: number|null, difference: number|null}>}
 */
export function activityStats(moods) {
	const ids = new Set(moods.flatMap((m) => m.activities ?? []))
	return [...ids].map((id) => {
		const withIt = moods.filter((m) => m.activities?.includes(id))
		const rated = withIt.filter((m) => m.mood).map((m) => m.mood)
		const others = moods.filter((m) => m.mood && !m.activities?.includes(id)).map((m) => m.mood)
		return {
			id,
			days: withIt.length,
			average: mean(rated),
			difference: rated.length >= MIN_RATED && others.length ? mean(rated) - mean(others) : null,
		}
	}).sort((a, b) => (b.difference ?? -Infinity) - (a.difference ?? -Infinity) || b.days - a.days)
}

// Fewer days of a kind of weather say nothing
const MIN_WEATHER_DAYS = 5

/**
 * @param {number} code WMO weather code of a day
 * @return {'sunny'|'cloudy'|'rain'|'snow'}
 */
function sky(code) {
	if (code <= 2) {
		return 'sunny'
	}
	if (code <= 48) {
		return 'cloudy'
	}
	return (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow' : 'rain'
}

/**
 * The mood of sunny, cloudy, rainy and snowy days, each compared with all days
 * that have weather. A kind of weather appears from five days on.
 *
 * @param {object[]} moods mood entries, with weather
 * @return {Array<{id: string, days: number, average: number, difference: number}>} in this order: sunny to snow
 */
export function weatherStats(moods) {
	const rated = moods.filter((m) => m.mood && Number.isInteger(m.weather?.code))
	const overall = mean(rated.map((m) => m.mood))
	return ['sunny', 'cloudy', 'rain', 'snow']
		.map((id) => ({ id, values: rated.filter((m) => sky(m.weather.code) === id).map((m) => m.mood) }))
		.filter(({ values }) => values.length >= MIN_WEATHER_DAYS)
		.map(({ id, values }) => ({ id, days: values.length, average: mean(values), difference: mean(values) - overall }))
}
