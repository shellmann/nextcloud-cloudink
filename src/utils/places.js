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
 * Flat, which is close enough within one region.
 *
 * @param {{lat: number, lon: number}} a first position
 * @param {{lat: number, lon: number}} b second position
 * @return {number} distance in kilometres
 */
export function distanceKm(a, b) {
	const east = (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)
	return 111.2 * Math.hypot(a.lat - b.lat, east)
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
 * Asks the browser, which asks the person.
 *
 * @return {Promise<{lat: number, lon: number}>} rounded as the server stores it: about a metre
 */
export function currentPosition() {
	const round = (v) => Math.round(v * 1e5) / 1e5
	return new Promise((resolve, reject) => {
		navigator.geolocation.getCurrentPosition(
			({ coords }) => resolve({ lat: round(coords.latitude), lon: round(coords.longitude) }),
			reject,
			{ timeout: 10000 },
		)
	})
}
