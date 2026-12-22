import { getCanonicalLocale } from '@nextcloud/l10n'

/**
 * Today as 'YYYY-MM-DD' in the browser's local time zone.
 *
 * @param {Date} [now] point in time, for tests
 * @return {string}
 */
export function todayIso(now = new Date()) {
	return toIso(now)
}

/**
 * @param {Date} date local date
 * @return {string} 'YYYY-MM-DD'
 */
export function toIso(date) {
	const y = date.getFullYear()
	const m = String(date.getMonth() + 1).padStart(2, '0')
	const d = String(date.getDate()).padStart(2, '0')
	return `${y}-${m}-${d}`
}

/**
 * @param {string} iso 'YYYY-MM-DD'
 * @return {Date} local midnight of that day
 */
export function fromIso(iso) {
	const [y, m, d] = iso.split('-').map(Number)
	return new Date(y, m - 1, d)
}

/**
 * @param {string} iso 'YYYY-MM-DD'
 * @param {number} days may be negative
 * @return {string}
 */
export function addDays(iso, days) {
	const date = fromIso(iso)
	date.setDate(date.getDate() + days)
	return toIso(date)
}

/**
 * @param {string} iso 'YYYY-MM-DD'
 * @return {boolean}
 */
export function isValidIso(iso) {
	if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
		return false
	}
	return toIso(fromIso(iso)) === iso
}

/**
 * Whole years between two dates (same month and day assumed).
 *
 * @param {string} earlier 'YYYY-MM-DD'
 * @param {string} later 'YYYY-MM-DD'
 * @return {number}
 */
export function yearsBetween(earlier, later) {
	return Number(later.slice(0, 4)) - Number(earlier.slice(0, 4))
}

/**
 * Greeting key for the hour of the day.
 *
 * @param {number} hour 0–23
 * @return {'morning'|'day'|'evening'|'night'}
 */
export function partOfDay(hour) {
	if (hour >= 5 && hour < 11) {
		return 'morning'
	}
	if (hour >= 11 && hour < 18) {
		return 'day'
	}
	if (hour >= 18 && hour < 23) {
		return 'evening'
	}
	return 'night'
}

/**
 * @param {string} iso 'YYYY-MM-DD'
 * @param {object} [options] Intl.DateTimeFormat options
 * @return {string}
 */
export function formatDate(iso, options = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) {
	return new Intl.DateTimeFormat(getCanonicalLocale(), options).format(fromIso(iso))
}

/**
 * Days of a month grid, padded so the first column is the locale's first day.
 *
 * @param {number} year full year
 * @param {number} month 1–12
 * @param {number} firstDay 0 = Sunday, 1 = Monday, …
 * @return {Array<string|null>} 'YYYY-MM-DD' or null for padding
 */
export function monthGrid(year, month, firstDay) {
	const first = new Date(year, month - 1, 1)
	const daysInMonth = new Date(year, month, 0).getDate()
	const offset = (first.getDay() - firstDay + 7) % 7
	const cells = Array(offset).fill(null)
	for (let d = 1; d <= daysInMonth; d++) {
		cells.push(toIso(new Date(year, month - 1, d)))
	}
	while (cells.length % 7 !== 0) {
		cells.push(null)
	}
	return cells
}

/**
 * @param {string} iso 'YYYY-MM-DD'
 * @param {number} firstDay 0 = Sunday, 1 = Monday, …
 * @return {string[]} the seven days of its week
 */
export function weekOf(iso, firstDay) {
	const start = addDays(iso, -((fromIso(iso).getDay() - firstDay + 7) % 7))
	return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}
