import { fetchAttachments, fetchDayPhotos, fetchJournal, fetchMemoriesDay, fetchMemoriesDays, fetchMemoriesFiles, fetchPhotos } from '../api.js'
import { DAY_LIMIT, dayId, earlierYears, readDays, readPhotos, readPhotosOfDays } from './memories.js'

/** As many per day as the search in the photo folder shows */
const PER_DAY = 8
/** So that one request to Memories does not get too large */
const DAYS_PER_REQUEST = 10

/** The folder Memories names while none is chosen: exactly this one */
const NO_FOLDER_YET = /\/files\/_empty_\/?\)?$/

/**
 * Memories answers like this until somebody has chosen a folder in it. That is
 * no failure: the photo folder of Cloudink is searched, without a word.
 *
 * @param {object} error of a request to Memories
 * @return {boolean} whether it failed for another reason, which is then logged
 */
function failedToAsk(error) {
	if (error?.response?.status === 404 && NO_FOLDER_YET.test(error.response.data?.message)) {
		return false
	}
	console.error('Cloudink: could not ask Memories, searching the photo folder instead', error)
	return true
}

/**
 * @param {string} date 'YYYY-MM-DD'
 * @param {number} [count] how many files Memories says the day has
 */
async function memoriesDay(date, count) {
	const day = dayId(date)
	const files = await fetchMemoriesDay(day)
	const photos = readPhotos(files, day)
	if (count > 0 && files.length === 0) {
		throw new Error('Memories counts files for a day, but lists none')
	}
	return {
		date,
		photos,
		unfetched: Math.max(0, (count ?? files.length) - files.length),
		truncated: files.length >= DAY_LIMIT,
	}
}

/**
 * @param {string[]} dates the days, newest first
 * @return {Promise<{found: ?object[], failed: boolean}>} `found`: the days Memories
 * has files for, null when it cannot answer
 */
async function fromMemories(dates) {
	try {
		// The short list of all days first, so that only days with files are asked for
		const counts = readDays(await fetchMemoriesDays())
		const found = await Promise.all(dates
			.filter((date) => counts.get(dayId(date)) > 0)
			.map((date) => memoriesDay(date, counts.get(dayId(date)))))
		return { found, failed: false }
	} catch (e) {
		return { found: null, failed: failedToAsk(e) }
	}
}

/**
 * The files attached to a day, or none when they cannot be listed: that must not
 * hide the other photos.
 *
 * @param {Promise<object[]>} request the list being fetched
 * @return {Promise<object[]>} what arrived
 */
async function orNone(request) {
	try {
		return await request
	} catch (e) {
		console.error('Cloudink: could not load the attached photos', e)
		return []
	}
}

/**
 * Attached photos of earlier years, and up to eight others of each day. The
 * attached ones are taken out before counting to eight, so they do not take the
 * place of others.
 *
 * @param {object[]} attached days of attached photos
 * @param {object[]} found days of Memories
 * @return {object[]} all days with photos, newest first
 */
function combine(attached, found) {
	const days = new Map(attached.map((day) => [day.date, day]))
	for (const { date, photos, unfetched } of found) {
		const own = days.get(date) ?? { date, photos: [], more: 0 }
		const known = new Set(own.photos.map((photo) => photo.id))
		const others = photos.filter((photo) => !known.has(photo.id))
		const all = [...own.photos, ...others.slice(0, PER_DAY)]
		if (all.length > 0) {
			days.set(date, { date, photos: all, more: own.more + Math.max(0, others.length - PER_DAY) + unfetched })
		}
	}
	return [...days.values()].sort((a, b) => b.date.localeCompare(a.date))
}

/**
 * Photos of the same day in earlier years: the attached ones, and those Memories
 * or else the search in the photo folder knows.
 *
 * @param {string} date 'YYYY-MM-DD'
 * @param {boolean} useMemories Memories is there and switched on
 * @return {Promise<{days: object[], memories: boolean, failed: boolean}>} the days with
 * photos, whether Memories knew some, and whether it was asked in vain
 */
export async function earlierPhotos(date, useMemories) {
	const { found, failed } = useMemories ? await fromMemories(earlierYears(date)) : { found: null, failed: false }
	if (found === null) {
		return { days: await fetchPhotos(date), memories: false, failed }
	}
	const days = combine(await orNone(fetchPhotos(date, { folder: false })), found)
	return { days, memories: found.some((day) => day.photos.length > 0), failed: false }
}

/**
 * Photos taken on the day itself, without those attached to the entry, which
 * are shown with it anyway.
 *
 * @param {string} date 'YYYY-MM-DD'
 * @param {boolean} useMemories Memories is there and switched on
 * @return {Promise<{photos: object[], more: number, truncated: boolean, failed: boolean}>}
 * `truncated`: there are more than could be counted
 */
export async function takenPhotos(date, useMemories) {
	let found = null
	let failed = false
	if (useMemories) {
		try {
			found = await memoriesDay(date)
		} catch (e) {
			failed = failedToAsk(e)
		}
	}
	if (found === null) {
		// The server leaves the attached ones out itself
		const { photos, more } = await fetchDayPhotos(date)
		return { photos, more, truncated: false, failed }
	}
	const attached = found.photos.length ? await orNone(fetchAttachments(date)) : []
	const known = new Set(attached.map((file) => file.id))
	const photos = found.photos.filter((photo) => !known.has(photo.id))
	return {
		photos: photos.slice(0, PER_DAY),
		more: Math.max(0, photos.length - PER_DAY),
		truncated: found.truncated,
		failed: false,
	}
}

/**
 * Every photo of a day, where the overview shows eight and a number.
 *
 * @param {string} date 'YYYY-MM-DD'
 * @param {object[]} shown the photos already there
 * @param {boolean} useMemories Memories is there and switched on
 * @return {Promise<{photos: object[], truncated: boolean}>} the shown ones and the rest
 */
export async function allPhotos(date, shown, useMemories) {
	const attached = (await orNone(fetchAttachments(date))).filter((file) => file.kind === 'image')
	let found = null
	if (useMemories) {
		try {
			found = await memoriesDay(date)
		} catch (e) {
			failedToAsk(e)
		}
	}
	const others = found ? found.photos : (await fetchDayPhotos(date, { all: true })).photos
	const known = new Set(shown.map((photo) => photo.id))
	const rest = [...attached, ...others].filter((photo) => !known.has(photo.id) && known.add(photo.id))
	return {
		photos: [...shown, ...rest.map(({ id, name }) => ({ id, name }))],
		truncated: found?.truncated ?? false,
	}
}

/**
 * @param {object[]} days of a journal page without the photo folder, so with attached photos only
 * @param {Map<number, object[]>} found Memories' photos by day number
 * @return {object[]} the days with both, eight to show and the rest counted
 */
function withMemories(days, found) {
	// A file attached to one day is not shown again for the day it was taken
	const attached = new Set(days.flatMap((day) => day.photos.map((photo) => photo.id)))
	return days.map((day) => {
		const others = (found.get(dayId(day.date)) ?? []).filter((photo) => !attached.has(photo.id))
		const all = [...day.photos, ...others]
		return { ...day, photos: all.slice(0, PER_DAY), more: day.more + Math.max(0, all.length - PER_DAY) }
	})
}

/**
 * Days of the journal with their photos, for the list, the photo overview, the
 * calendar and the map. With Memories the photos of a day come from it,
 * otherwise from the photo folder.
 *
 * @param {boolean} useMemories Memories is there and switched on
 * @param {function(object): Promise<object>} [request] asks the server: for a page, or for certain days
 * @return {function(object): Promise<{days: object[], next?: ?string, failed?: boolean}>}
 * `failed`: Memories did not answer, the photos are from the photo folder
 */
export function journalPages(useMemories, request = fetchJournal) {
	// Which days have files at all: asked once, the same for every page
	let counts = null
	return async (page) => {
		if (!useMemories) {
			return request(page)
		}
		try {
			counts ??= fetchMemoriesDays().then(readDays)
			const known = await counts
			const { days, next } = await request({ ...page, folder: false })
			const ids = days.map((day) => dayId(day.date)).filter((id) => known.get(id) > 0)
			const found = new Map()
			for (let i = 0; i < ids.length; i += DAYS_PER_REQUEST) {
				const chunk = ids.slice(i, i + DAYS_PER_REQUEST)
				for (const [id, photos] of readPhotosOfDays(await fetchMemoriesFiles(chunk), chunk)) {
					found.set(id, photos)
				}
			}
			return { days: withMemories(days, found), next }
		} catch (e) {
			const failed = failedToAsk(e)
			// Ask again next time, it may answer then
			counts = null
			return { ...await request(page), failed }
		}
	}
}
