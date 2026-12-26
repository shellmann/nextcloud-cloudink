import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { DAY_LIMIT } from './utils/memories.js'

const base = (path) => generateUrl(`/apps/cloudink/api${path}`)

/**
 * @param {string} date 'YYYY-MM-DD'
 * @return {Promise<object|null>}
 */
export async function fetchEntry(date) {
	const { data } = await axios.get(base(`/entries/${date}`))
	return data.entry
}

/**
 * @param {string} date 'YYYY-MM-DD'
 * @param {{content: string, mood: number|null, moodWord: string, activities?: string[], place?: object|null, base?: string}} payload entry data;
 * base is the version it started from, a newer one answers with 409
 * @return {Promise<object|null>} saved entry, or null when the day became empty
 */
export async function saveEntry(date, payload) {
	// null means "keep" to the server, an empty object removes the place
	const body = payload.place === null ? { ...payload, place: {} } : payload
	const { data } = await axios.put(base(`/entries/${date}`), body)
	return data.entry
}

/**
 * @param {string} from 'YYYY-MM-DD'
 * @param {string} to 'YYYY-MM-DD'
 * @return {Promise<object[]>}
 */
export async function fetchRange(from, to) {
	const { data } = await axios.get(base('/entries'), { params: { from, to } })
	return data
}

/**
 * A page of the journal, newest day first.
 *
 * @param {object} [page] which one
 * @param {string} [page.before] only days before this one, 'YYYY-MM-DD'
 * @param {number} [page.limit] at most so many days
 * @param {boolean} [page.folder] false: only attached photos, without searching the photo folder
 * @return {Promise<{days: object[], next: ?string}>}
 */
export async function fetchJournal({ before = '', limit = 30, folder = true } = {}) {
	const { data } = await axios.get(base('/journal'), { params: { before, limit, ...(!folder && { folder: 0 }) } })
	return data
}

/**
 * @param {object} which what is asked for
 * @param {string[]} which.dates 'YYYY-MM-DD', at most 62
 * @param {boolean} [which.folder] false: only attached photos, without searching the photo folder
 * @return {Promise<{days: object[]}>} these days as the journal lists them
 */
export async function fetchJournalDays({ dates, folder = true }) {
	const { data } = await axios.get(base('/journal/days'), { params: { dates: dates.join(','), ...(!folder && { folder: 0 }) } })
	return data
}

/**
 * @param {string} date 'YYYY-MM-DD'
 * @return {Promise<object[]>}
 */
export async function fetchOnThisDay(date) {
	const { data } = await axios.get(base(`/entries/${date}/on-this-day`))
	return data
}

/**
 * @param {string} today 'YYYY-MM-DD'
 * @return {Promise<{streak: number, total: number}>}
 */
export async function fetchSummary(today) {
	const { data } = await axios.get(base('/summary'), { params: { today } })
	return data
}

/**
 * @param {string} query searched words
 * @return {Promise<{words: string[], results: object[], more: boolean}>}
 */
export async function searchEntries(query) {
	// POST keeps the words out of the server's access log
	const { data } = await axios.post(base('/search'), { query })
	return data
}

/**
 * @param {object} settings the settings to change
 * @return {Promise<object>}
 */
export async function saveSettings(settings) {
	const { data } = await axios.put(base('/settings'), settings)
	return data
}

/**
 * @return {Promise<Array<{date: string, mood: number|null, moodWord: string|null}>>}
 */
export async function fetchMoods() {
	const { data } = await axios.get(base('/moods'))
	return data
}

/**
 * @return {Promise<object[]>} entries of the chosen day of the year, newest first
 */
export async function fetchAnniversary() {
	const { data } = await axios.get(base('/anniversary'))
	return data
}

/**
 * @param {string} date 'YYYY-MM-DD'
 * @param {object} [options] what to leave out
 * @param {boolean} [options.folder] false: only attached photos, without searching the photo folder
 * @return {Promise<Array<{date: string, photos: object[], more: number}>>} photos of earlier years' same day
 */
export async function fetchPhotos(date, { folder = true } = {}) {
	const { data } = await axios.get(base(`/entries/${date}/photos`), folder ? undefined : { params: { folder: 0 } })
	return data
}

/**
 * @param {string} date 'YYYY-MM-DD'
 * @param {object} [options] all: not only the first eight
 * @param {boolean} [options.all] every photo of the day
 * @return {Promise<{photos: object[], more: number}>} photos of the photo folder taken on that day
 */
export async function fetchDayPhotos(date, { all = false } = {}) {
	const { data } = await axios.get(base(`/entries/${date}/day-photos`), { params: all ? { all: 1 } : {} })
	return data
}

/**
 * Asked of the Memories app itself, the way its own pages do.
 *
 * @return {Promise<object[]>} every day with photos, with how many; without the photos
 */
export async function fetchMemoriesDays() {
	const { data } = await axios.get(generateUrl('/apps/memories/api/days'), { params: { nopreload: 1 } })
	return data
}

/**
 * @param {number} day Memories' day number
 * @return {Promise<object[]>} the first files of that day, oldest first
 */
export async function fetchMemoriesDay(day) {
	const { data } = await axios.get(generateUrl(`/apps/memories/api/days/${day}`), { params: { limit: DAY_LIMIT, reverse: 1 } })
	return data
}

/**
 * @param {number[]} days Memories' day numbers
 * @return {Promise<object[]>} all files of these days
 */
export async function fetchMemoriesFiles(days) {
	const { data } = await axios.get(generateUrl(`/apps/memories/api/days/${days.join(',')}`))
	return data
}

/**
 * @return {Promise<object[]>} every entry with its text, oldest first
 */
export async function fetchAllEntries() {
	const { data } = await axios.get(base('/export'))
	return data
}

export const exportZipUrl = () => base('/export/zip')

/**
 * @param {string} date 'YYYY-MM-DD'
 * @return {Promise<{events: object[]}>} calendar events of the day
 */
export async function fetchDay(date) {
	const { data } = await axios.get(base(`/entries/${date}/day`))
	return data
}

/**
 * Asked of the MovieDB app itself, so its tables are its own business.
 *
 * @param {string} date 'YYYY-MM-DD'
 * @return {Promise<object[]>} films and shows watched that day
 */
export async function fetchWatched(date) {
	const { data } = await axios.get(generateUrl(`/apps/moviedb/api/watched/${date}`))
	return data.watched
}

/**
 * @param {string} date 'YYYY-MM-DD'
 * @return {Promise<object[]>} photos and voice notes of the day
 */
export async function fetchAttachments(date) {
	const { data } = await axios.get(base(`/entries/${date}/attachments`))
	return data
}

/**
 * @param {string} date 'YYYY-MM-DD'
 * @param {Blob} file photo or recording
 * @param {string} name file name
 * @return {Promise<object[]>} the day's files afterwards
 */
export async function addAttachment(date, file, name) {
	const form = new FormData()
	form.append('file', file, name)
	const { data } = await axios.post(base(`/entries/${date}/attachments`), form)
	return data
}

/**
 * @param {string} date 'YYYY-MM-DD'
 * @param {number} id file id
 * @return {Promise<object[]>} the day's files afterwards
 */
export async function removeAttachment(date, id) {
	const { data } = await axios.delete(base(`/entries/${date}/attachments/${id}`))
	return data
}

/**
 * @param {string} date 'YYYY-MM-DD'
 * @return {Promise<{code: number, max: number, min: number}|null>} weather at the day's place
 */
export async function fetchWeather(date) {
	const { data } = await axios.post(base(`/entries/${date}/weather`))
	return data.weather
}

/**
 * @param {{lat: number, lon: number}} position a chosen place
 * @return {Promise<?string>} the town there
 */
export async function fetchPlaceName({ lat, lon }) {
	const { data } = await axios.post(base('/place-name'), { lat, lon })
	return data.name
}

/**
 * @param {string} name of a village or town, as typed
 * @param {?{lat: number, lon: number}} near where it is expected to be close to
 * @return {Promise<Array<{lat: number, lon: number, name: string, detail: string}>>} up to three places it may mean
 */
export async function searchPlaces(name, near) {
	const { data } = await axios.post(base('/place-search'), { name, lat: near?.lat, lon: near?.lon })
	return data.places
}

/**
 * @return {Promise<Array<{date: string, lat: number, lon: number, name: string, mood: number|null}>>}
 */
export async function fetchPlaces() {
	const { data } = await axios.get(base('/places'))
	return data
}

/**
 * @param {File} file ZIP from the export
 * @param {'preview'|'skip'|'append'} mode what to do with it
 * @return {Promise<object>} what is in it, or what was done
 */
export async function importZip(file, mode) {
	const form = new FormData()
	form.append('file', file)
	form.append('mode', mode)
	const { data } = await axios.post(base('/import'), form)
	return data
}
