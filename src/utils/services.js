import { loadState } from '@nextcloud/initial-state'

/** OpenStreetMap, unless the administrator chose others */
const DEFAULTS = {
	// tells the server which services this page showed
	id: '',
	tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
	attribution: '',
	tileService: 'openstreetmap.org',
	searchService: 'openstreetmap.org',
}

/** @return {typeof DEFAULTS} where map pictures and the place search come from */
export function services() {
	return { ...DEFAULTS, ...loadState('cloudink', 'services', DEFAULTS) }
}
