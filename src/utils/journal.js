import { generateUrl } from '@nextcloud/router'
import { formatDate } from './dates.js'

/**
 * @param {number} id file id
 * @param {number} [size] edge length in pixels
 * @return {string} address of a square preview
 */
export function previewUrl(id, size = 256) {
	return generateUrl('/core/preview?fileId={id}&x={size}&y={size}&a=0', { id, size })
}

/**
 * @param {Array<{date: string}>} days newest first
 * @return {Array<{month: string, title: string, days: object[]}>} the same, by month
 */
export function byMonth(days) {
	const months = []
	for (const day of days) {
		const month = day.date.slice(0, 7)
		if (months.at(-1)?.month !== month) {
			months.push({ month, title: formatDate(`${month}-01`, { month: 'long', year: 'numeric' }), days: [] })
		}
		months.at(-1).days.push(day)
	}
	return months
}

/**
 * @param {unknown} value e.g. from the address
 * @return {boolean} whether it is a month, 'YYYY-MM'
 */
export function isMonth(value) {
	return typeof value === 'string' && /^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(value)
}

/**
 * @param {string} month 'YYYY-MM'
 * @return {string} the first day after it, 'YYYY-MM-DD'
 */
export function monthAfter(month) {
	const [year, number] = month.split('-').map(Number)
	return new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10)
}
