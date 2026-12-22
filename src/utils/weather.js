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

/**
 * @param {{code: number, max: number, min: number}} weather of a day
 * @return {{symbol: string, text: string}}
 */
export function describeWeather({ code, max, min }) {
	const kind = KINDS.find((k) => code <= k.upTo) ?? KINDS[0]
	const degrees = new Intl.NumberFormat(getCanonicalLocale(), { maximumFractionDigits: 0 })
	return { symbol: kind.symbol, text: `${kind.label()}, ${degrees.format(min)} / ${degrees.format(max)} °C` }
}
