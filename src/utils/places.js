import { t } from '@nextcloud/l10n'

/** The middle of Germany, seen from far away */
const NOWHERE = { center: [51, 10], zoom: 5 }

/**
 * @param {Array<{date: string, lat: number, lon: number}>} places of days
 * @return {?{date: string, lat: number, lon: number}} the one of the latest day
 */
export function newestPlace(places) {
	return places.reduce((best, place) => (!best || place.date > best.date ? place : best), null)
}

/**
 * A place as a note in the text: two places may share a name, so the position
 * goes along, in full.
 *
 * @param {{name?: string, lat?: number, lon?: number, pin?: {lat: number, lon: number}}} place of a day
 * @return {string}
 */
export function describePlace(place) {
	const at = (spot) => `${spot.lat}, ${spot.lon}`
	let position = ''
	if (place.lat !== undefined) {
		position = at(place)
	} else if (place.pin) {
		position = t('cloudink', 'pin not confirmed yet: {position}', { position: at(place.pin) }, { escape: false })
	}
	const name = (place.name ?? '').trim()
	return name && position ? `${name} (${position})` : name || position
}

/**
 * Places of other days whose name contains what is typed: those that start with
 * it first, then the latest. The same place is offered once.
 *
 * @param {Array<{date: string, lat: number, lon: number, name: string}>} places of days
 * @param {string} typed so far
 * @return {Array<{date: string, lat: number, lon: number, name: string}>} at most three
 */
export function matchingPlaces(places, typed) {
	const wanted = typed.trim().toLocaleLowerCase()
	if (!wanted) {
		return []
	}
	const lower = (place) => (place.name ?? '').toLocaleLowerCase()
	const found = places
		.filter((place) => lower(place).includes(wanted))
		.sort((a, b) => lower(b).startsWith(wanted) - lower(a).startsWith(wanted) || b.date.localeCompare(a.date))
	// "Smallby" and "Smallby, Greatby" are one village
	const village = (place) => lower(place).split(',')[0].trim()
	const offered = []
	for (const place of found) {
		// About ten kilometres: further apart, two places may share a name
		const known = offered.some((other) => village(other) === village(place)
			&& Math.abs(other.lat - place.lat) < 0.1 && Math.abs(other.lon - place.lon) < 0.15)
		if (!known && offered.push(place) === 3) {
			break
		}
	}
	return offered
}

/**
 * The map is off by a pixel or so: about ten metres are still the same spot.
 *
 * @param {?{lat?: number, lon?: number}} a first position
 * @param {?{lat?: number, lon?: number}} b second position
 * @return {boolean}
 */
export function samePosition(a, b) {
	return a?.lat !== undefined && b?.lat !== undefined
		&& Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lon - b.lon) < 1e-4
}

/**
 * Where the map to choose a place opens.
 *
 * @param {?{lat?: number, lon?: number}} start position of the day
 * @param {Array<{date: string, lat: number, lon: number}>} places of other days
 * @return {{center: number[], zoom: number}}
 */
export function pickerStart(start, places = []) {
	if (start?.lat !== undefined) {
		return { center: [start.lat, start.lon], zoom: 15 }
	}
	const newest = newestPlace(places)
	return newest ? { center: [newest.lat, newest.lon], zoom: 12 } : NOWHERE
}

/** Browsers only tell the position over https, or on the machine itself */
export function canLocate() {
	return Boolean(navigator.geolocation) && window.isSecureContext
}

/**
 * A coordinate to about a metre, as the server stores it: the same arithmetic
 * as EntryService::degrees, so that both agree also on a boundary.
 *
 * @param {number} value in degrees
 * @return {number}
 */
export function roundDegrees(value) {
	return (value < 0 ? -1 : 1) * Math.floor(Math.abs(value) * 1e5 + 0.5) / 1e5
}

/**
 * Asks the browser, which asks the person.
 *
 * @return {Promise<{lat: number, lon: number}>} rounded as the server stores it: about a metre
 */
export function currentPosition() {
	return new Promise((resolve, reject) => {
		navigator.geolocation.getCurrentPosition(
			({ coords }) => resolve({ lat: roundDegrees(coords.latitude), lon: roundDegrees(coords.longitude) }),
			reject,
			{ timeout: 10000 },
		)
	})
}
