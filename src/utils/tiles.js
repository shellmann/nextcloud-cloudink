import { t } from '@nextcloud/l10n'
import L from 'leaflet'
import { services } from './services.js'

/**
 * A map with the pictures and zoom buttons in the user's language.
 *
 * @param {HTMLElement} element to draw in
 * @return {L.Map}
 */
export function createMap(element) {
	const map = L.map(element, { zoomControl: false })
	L.control.zoom({ zoomInTitle: t('cloudink', 'Zoom in'), zoomOutTitle: t('cloudink', 'Zoom out') }).addTo(map)
	addTiles(map)
	return map
}

/** @param {L.Map} map to fill with pictures */
function addTiles(map) {
	const { tiles, attribution } = services()
	// Leaflet takes HTML here, the administrator's words are plain text
	const extra = document.createElement('span')
	extra.textContent = attribution
	L.tileLayer(tiles, {
		maxZoom: 19,
		attribution: ['&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', extra.innerHTML]
			.filter(Boolean).join(', '),
		// OpenStreetMap refuses requests that do not say where they come from;
		// only the server's address is sent, not the page
		referrerPolicy: 'origin',
	}).addTo(map)
}
