import { getCanonicalLocale, t } from '@nextcloud/l10n'

// WMO weather codes, as Open-Meteo reports them
const KINDS = [
	{ upTo: 0, symbol: '☀️', label: () => t('cloudink', 'Clear') },
	{ upTo: 2, symbol: '🌤️', label: () => t('cloudink', 'Partly cloudy') },
	{ upTo: 3, symbol: '☁️', label: () => t('cloudink', 'Overcast') },
	{ upTo: 48, symbol: '🌫️', label: () => t('cloudink', 'Fog') },
	{ upTo: 57, symbol: '🌦️', label: () => t('cloudink', 'Drizzle') },
	{ upTo: 67, symbol: '🌧️', label: () => t('cloudink', 'Rain') },
	{ upTo: 77, symbol: '🌨️', label: () => t('cloudink', 'Snow') },
	{ upTo: 82, symbol: '🌧️', label: () => t('cloudink', 'Showers') },
	{ upTo: 86, symbol: '🌨️', label: () => t('cloudink', 'Snow showers') },
	{ upTo: 99, symbol: '⛈️', label: () => t('cloudink', 'Thunderstorm') },
]

/** @param {?{lat?: number, lon?: number}} place of a day */
function positionOf(place) {
	return place?.lat === undefined ? null : `${place.lat},${place.lon}`
}

/**
 * Weather belongs to the position it was looked up for, not to the day.
 *
 * @param {?object} place the weather is for
 * @param {?object} weather there
 * @return {?{at: string, weather: object}}
 */
export function weatherThere(place, weather) {
	const at = positionOf(place)
	return weather && at !== null ? { at, weather } : null
}

/**
 * @param {?{at: string, weather: object}} known weather
 * @param {?object} place shown now
 * @return {?object} the weather, only if it is the one of this place
 */
export function weatherFor(known, place) {
	return known && known.at === positionOf(place) ? known.weather : null
}

/**
 * @param {{code: number, max: number, min: number}} weather of a day
 * @return {{symbol: string, text: string}}
 */
export function describeWeather({ code, max, min }) {
	const kind = KINDS.find((k) => code <= k.upTo) ?? KINDS[0]
	const degrees = new Intl.NumberFormat(getCanonicalLocale(), { maximumFractionDigits: 0 })
	return { symbol: kind.symbol, text: `${kind.label()}, ${degrees.format(min)} / ${degrees.format(max)} °C` }
}
