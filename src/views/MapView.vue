<template>
	<div class="map">
		<header class="map__header">
			<h2 class="map__title hidden-visually">
				{{ t('cloudink', 'Map') }}
			</h2>
		</header>

		<p v-if="memoriesFailed" class="map__note" role="status">
			{{ t('cloudink', 'Memories did not answer, so photos come from your photo folder.') }}
		</p>

		<p v-if="state === 'error'" class="map__note" role="alert">
			{{ t('cloudink', 'The places could not be loaded. Try again later.') }}
			<button type="button" class="lb-pill" @click="load">
				{{ t('cloudink', 'Try again') }}
			</button>
		</p>
		<p v-else-if="state === 'loading'" class="map__note">
			{{ t('cloudink', 'Loading …') }}
		</p>
		<p v-else-if="places.length === 0" class="map__note">
			{{ t('cloudink', 'No places yet. Add one on the Today page under "Add place".') }}
		</p>

		<div v-if="places.length" class="map__toolbar">
			<span class="map__count">
				{{ n('cloudink', '%n day with a place', '%n days with a place', places.length) }}
			</span>
			<button type="button" class="lb-pill" @click="showAll">
				{{ t('cloudink', 'Show all places') }}
			</button>
			<button
				v-if="canLocate"
				type="button"
				class="lb-pill"
				:disabled="locating"
				@click="locate">
				{{ t('cloudink', 'Go to my location') }}
			</button>
			<span class="map__status" role="status">{{ status }}</span>
		</div>

		<div v-show="places.length" ref="map" class="map__canvas" />

		<!-- What the map shows, as text: of the chosen point, or of the visible part -->
		<section v-if="places.length" class="map__details">
			<div class="map__heading">
				<h3 ref="heading" class="map__name" tabindex="-1">
					{{ heading }}
				</h3>
				<button
					v-if="spread"
					type="button"
					class="lb-pill"
					@click="zoomIn">
					{{ t('cloudink', 'Zoom in') }}
				</button>
				<button
					v-if="selected"
					type="button"
					class="lb-pill"
					@click="select(null)">
					{{ t('cloudink', 'Clear selection') }}
				</button>
			</div>
			<p v-if="listed.length === 0" class="map__note">
				{{ t('cloudink', 'There are no days in this part of the map.') }}
			</p>
			<ul v-else class="map__list">
				<li v-for="day in rows" :key="day.date">
					<DayRow :day="day" withMonth />
				</li>
			</ul>
			<p v-if="listed.length > limit" class="map__more">
				<button type="button" class="lb-pill" @click="limit += PAGE">
					{{ t('cloudink', 'Show older days') }}
				</button>
			</p>
		</section>
	</div>
</template>

<script>
import { showInfo } from '@nextcloud/dialogs/toast'
import { n, t } from '@nextcloud/l10n'
import L from 'leaflet'
import DayRow from '../components/DayRow.vue'
import { fetchJournalDays, fetchPlaces } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { cluster } from '../utils/clusters.js'
import { journalPages } from '../utils/photos.js'
import { canLocate, currentPosition } from '../utils/places.js'
import { createMap } from '../utils/tiles.js'

import 'leaflet/dist/leaflet.css'

/** Days shown under the map at a time */
const PAGE = 10
/** Points closer than this, in pixels, become one */
const RADIUS = 44
/** Degrees, about 100 m: points further apart than this can be told apart by zooming in */
const APART = 0.001

export default {
	name: 'MapView',
	components: { DayRow },

	data() {
		return {
			memoriesFailed: false,
			// Newest first
			places: [],
			state: 'loading',
			// Dates of the chosen point, or null
			selected: null,
			// Dates within the visible part of the map
			visible: [],
			// date -> the day as the journal lists it
			details: {},
			limit: PAGE,
			locating: false,
			status: '',
			PAGE,
		}
	},

	computed: {
		canLocate,

		// Whether map pictures may be loaded right now
		allowed() {
			const settings = useSettingsStore()
			return settings.map && !settings.mapStale
		},

		byDate() {
			return new Map(this.places.map((place) => [place.date, place]))
		},

		listed() {
			return this.selected ?? this.visible
		},

		shown() {
			return this.listed.slice(0, this.limit)
		},

		// Until the details are there, what the map already knows
		rows() {
			return this.shown.map((date) => this.details[date] ?? {
				date,
				mood: this.byDate.get(date).mood,
				place: this.byDate.get(date).name,
				photos: [],
				more: 0,
			})
		},

		spread() {
			if (!this.selected) {
				return false
			}
			const chosen = this.selected.map((date) => this.byDate.get(date))
			const range = (values) => Math.max(...values) - Math.min(...values)
			return range(chosen.map((p) => p.lat)) > APART || range(chosen.map((p) => p.lon)) > APART
		},

		heading() {
			if (!this.selected) {
				return t('cloudink', 'In this part of the map')
			}
			const count = n('cloudink', '%n day', '%n days', this.selected.length)
			return `${this.nameOf(this.selected)} · ${count}`
		},
	},

	watch: {
		shown: 'loadDetails',

		// Switched off elsewhere: no further pictures
		allowed(on) {
			if (!on) {
				showInfo(useSettingsStore().map
					? t('cloudink', 'The map service changed while this page was open. Reload the page to see the new one.')
					: t('cloudink', 'The map was switched off on another device.'))
				this.map?.remove()
				this.map = null
				this.$router.replace({ name: 'today' })
			}
		},
	},

	created() {
		const settings = useSettingsStore()
		this.fetchDays = journalPages(settings.memories && settings.memoriesAvailable, fetchJournalDays)
		// Dates already asked for, so that moving the map does not ask again
		this.asked = new Set()
	},

	mounted() {
		this.load()
	},

	beforeUnmount() {
		this.gone = true
		this.map?.remove()
	},

	methods: {
		async load() {
			this.state = 'loading'
			// Ask before any picture is loaded: another tab or device may have
			// switched the map off
			const checked = await useSettingsStore().refresh()
			if (this.gone) {
				return
			}
			if (!checked) {
				this.state = 'error'
				return
			}
			if (!this.allowed) {
				this.$router.replace({ name: 'today' })
				return
			}
			try {
				this.places = (await fetchPlaces()).reverse()
				this.state = 'done'
			} catch (e) {
				console.error('Cloudink: could not load places', e)
				this.state = 'error'
				return
			}
			if (this.places.length && !this.gone) {
				await this.$nextTick()
				if (this.allowed && !this.gone) {
					this.draw()
				}
			}
		},

		draw() {
			this.map = createMap(this.$refs.map)
			this.markers = L.layerGroup().addTo(this.map)
			this.map.on('zoomend', this.drawMarkers)
			this.map.on('moveend', this.look)
			this.map.on('click', () => this.select(null))
			this.showAll()
			this.drawMarkers()
			this.look()
		},

		// One circle with a number for the days that would overlap
		drawMarkers() {
			const zoom = this.map.getZoom()
			const points = this.places.map((p) => this.map.project([p.lat, p.lon], zoom))
			this.markers.clearLayers()
			for (const members of cluster(points, RADIUS)) {
				const group = members.map((i) => this.places[i])
				const dates = group.map((p) => p.date)
				const mean = (key) => group.reduce((sum, p) => sum + p[key], 0) / group.length
				const chosen = this.selected && dates.some((date) => this.selected.includes(date))
				const label = `${this.nameOf(dates)}, ${n('cloudink', '%n day', '%n days', dates.length)}`
				const marker = L.marker([mean('lat'), mean('lon')], {
					icon: L.divIcon({
						className: chosen ? 'map__pin map__pin--chosen' : 'map__pin',
						// Only a number, never the user's text
						html: String(dates.length),
						iconSize: [36, 36],
					}),
					title: label,
				})
				marker.on('click keypress', (event) => {
					if (event.type === 'click' || event.originalEvent.keyCode === 13) {
						this.select(dates, event.type === 'keypress')
					}
				})
				// The element only exists once the map has a view
				marker.on('add', () => {
					const element = marker.getElement()
					element.setAttribute('aria-label', label)
					// Leaflet makes it a button but only hears Enter; a button takes the space bar too
					element.addEventListener('keydown', (event) => {
						if (event.key === ' ') {
							event.preventDefault()
							this.select(dates, true)
						}
					})
				})
				this.markers.addLayer(marker)
			}
		},

		look() {
			const bounds = this.map.getBounds()
			this.visible = this.places.filter((p) => bounds.contains([p.lat, p.lon])).map((p) => p.date)
		},

		/**
		 * @param {?string[]} dates of a point, null for none
		 * @param {boolean} [focus] by keyboard: go on reading at the list
		 */
		async select(dates, focus = false) {
			this.selected = dates
			this.limit = PAGE
			this.drawMarkers()
			if (dates) {
				await this.$nextTick()
				if (focus) {
					this.$refs.heading.focus({ preventScroll: true })
				}
				// Only when the list is (nearly) out of sight, so that the map stays
				const { heading } = this.$refs
				if (heading.getBoundingClientRect().top > window.innerHeight * 0.8) {
					heading.scrollIntoView({ block: 'center', behavior: 'smooth' })
				}
			}
		},

		// The place of these days, or how many places they are
		nameOf(dates) {
			const names = [...new Set(dates.map((date) => this.byDate.get(date).name).filter(Boolean))]
			if (names.length === 0) {
				return t('cloudink', 'Selected place')
			}
			return names.length === 1 ? names[0] : n('cloudink', '%n place', '%n places', names.length)
		},

		showAll() {
			this.map.fitBounds(this.places.map((p) => [p.lat, p.lon]), { padding: [40, 40], maxZoom: 13 })
		},

		zoomIn() {
			const chosen = this.selected.map((date) => this.byDate.get(date))
			this.map.fitBounds(chosen.map((p) => [p.lat, p.lon]), { padding: [60, 60], maxZoom: 17 })
		},

		async locate() {
			this.locating = true
			this.status = t('cloudink', 'Looking for your location …')
			try {
				const { lat, lon } = await currentPosition()
				this.status = ''
				this.select(null)
				this.map.setView([lat, lon], 13)
			} catch (e) {
				console.error('Cloudink: no location', e)
				this.status = t('cloudink', 'Your location is not available.')
			} finally {
				this.locating = false
			}
		},

		async loadDetails(dates) {
			const missing = dates.filter((date) => !this.asked.has(date))
			if (missing.length === 0) {
				return
			}
			missing.forEach((date) => this.asked.add(date))
			try {
				const { days, failed } = await this.fetchDays({ dates: missing })
				this.memoriesFailed ||= Boolean(failed)
				for (const day of days) {
					this.details[day.date] = day
				}
			} catch (e) {
				console.error('Cloudink: could not load the days of the map', e)
				// Ask again when they are shown the next time
				missing.forEach((date) => this.asked.delete(date))
			}
		},
	},
}
</script>

<style scoped lang="scss">
.map {
	max-width: 960px;
	margin: 0 auto;
	padding: 18px 24px 48px;
}

.map__note {
	color: var(--j-text-soft);
}

.map__toolbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	margin-bottom: 10px;
}

.map__count {
	margin-inline-end: auto;
	font-weight: 700;
	color: var(--j-text);
}

.map__status {
	width: 100%;
	color: var(--j-text-soft);

	&:empty {
		display: none;
	}
}

.map__canvas {
	height: 52vh;
	min-height: 300px;
	border-radius: var(--j-radius);
	// keeps the map's controls below Nextcloud's menus
	isolation: isolate;

	// Leaflet creates these itself
	:deep(.map__pin) {
		display: flex;
		align-items: center;
		justify-content: center;
		border: 2px solid #fff;
		border-radius: 50%;
		background: var(--j-accent);
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
		color: #fff;
		font-size: 14px;
		font-weight: 700;
		cursor: pointer;
	}

	:deep(.map__pin--chosen) {
		background: #1e1e24;
		outline: 3px solid var(--j-accent);
	}
}

.map__heading {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	margin: 18px 0 10px;
}

.map__name {
	margin: 0;
	margin-inline-end: auto;
	font-size: 18px;
	font-weight: 700;
	color: var(--j-text);
}

.map__list {
	margin: 0;
	padding: 0;
	overflow: hidden;
	border-radius: var(--j-radius);
	background: var(--j-surface);
	list-style: none;

	li + li {
		border-top: 1px solid var(--j-border);
	}
}

.map__more {
	text-align: center;
}

@media (max-width: 520px) {
	.map {
		padding-inline: 10px;
	}
}
</style>
