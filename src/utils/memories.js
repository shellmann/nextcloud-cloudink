/** How many files of one day Memories is asked for: eight to show, and room for the attached ones */
export const DAY_LIMIT = 50
const YEARS = 20
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Memories counts days from 1 January 1970, by the date on the camera's clock.
 *
 * @param {string} date 'YYYY-MM-DD'
 * @return {number} the day's number
 */
export function dayId(date) {
	const [year, month, day] = date.split('-').map(Number)
	return Date.UTC(year, month - 1, day) / DAY_MS
}

/**
 * The same month and day in earlier years, newest first.
 *
 * @param {string} date 'YYYY-MM-DD'
 * @return {string[]} only dates that exist, so 29 February in leap years only
 */
export function earlierYears(date) {
	const [year, month, day] = date.split('-').map(Number)
	const dates = []
	for (let y = year - 1; y >= year - YEARS; y--) {
		const other = new Date(Date.UTC(y, month - 1, day))
		if (other.getUTCMonth() === month - 1) {
			dates.push(other.toISOString().slice(0, 10))
		}
	}
	return dates
}

// Memories promises nothing about its answers. One that does not look as
// expected is an error, so that it is not taken for "no photos".
const unknownForm = () => new Error('Memories answered in an unknown form')

/**
 * @param {unknown} days of GET /apps/memories/api/days
 * @return {Map<number, number>} day number to number of files
 */
export function readDays(days) {
	if (!Array.isArray(days) || !days.every((day) => Number.isInteger(day?.dayid) && Number.isInteger(day.count))) {
		throw unknownForm()
	}
	return new Map(days.map((day) => [day.dayid, day.count]))
}

/**
 * @param {unknown} files of GET /apps/memories/api/days/{id,id,…}
 * @param {number[]} days the days asked for
 * @return {Map<number, Array<{id: number, name: string}>>} day number to its photos
 */
export function readPhotosOfDays(files, days) {
	if (!Array.isArray(files) || !files.every((file) => days.includes(file?.dayid))) {
		throw unknownForm()
	}
	return new Map(days.map((day) => [day, readPhotos(files.filter((file) => file.dayid === day), day)]))
}

/**
 * @param {unknown} files of GET /apps/memories/api/days/{id}
 * @param {number} day the day asked for
 * @return {Array<{id: number, name: string}>} its photos, oldest first; Memories lists videos too
 */
export function readPhotos(files, day) {
	const known = (file) => file?.dayid === day && Number.isInteger(file.fileid)
		&& typeof file.mimetype === 'string' && typeof file.basename === 'string'
	if (!Array.isArray(files) || !files.every(known)) {
		throw unknownForm()
	}
	return files
		.filter((file) => file.mimetype.startsWith('image/'))
		.sort((a, b) => a.epoch - b.epoch)
		.map((file) => ({ id: file.fileid, name: file.basename }))
}
