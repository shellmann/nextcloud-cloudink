<template>
	<NcDialog
		:name="t('cloudink', 'Choose on the map')"
		size="large"
		@update:open="(open) => open || $emit('close')">
		<div v-if="settings.mapStale" class="picker__consent">
			<p>{{ t('cloudink', 'The map service changed while this page was open. Reload the page to see the new one.') }}</p>
		</div>
		<div v-else-if="!settings.map" class="picker__consent">
			<p>{{ t('cloudink', 'The map pictures come from {service}. It learns your device\'s address, the address of this Nextcloud and which part of the map you look at.', { service: services.tileService }, { escape: false }) }}</p>
			<p>{{ t('cloudink', 'Your Nextcloud also asks {service} for the name of a chosen place, and of the place under the pin when you move the map by keyboard or go to your location. The position is rounded to about a hundred meters.', { service: services.searchService }, { escape: false }) }}</p>
			<p>{{ t('cloudink', 'When you type the name of a place, your Nextcloud asks there where it is, so that the map and the weather fit.') }}</p>
			<NcButton variant="primary" @click="allow">
				{{ t('cloudink', 'Show the map') }}
			</NcButton>
		</div>
		<template v-else>
			<p class="picker__hint">
				{{ t('cloudink', 'Click or move the map until the pin is on your place.') }}
			</p>
			<div class="picker__frame">
				<div
					ref="map"
					class="picker__map"
					role="application"
					:aria-label="t('cloudink', 'Map to choose a place: arrow keys move it, plus and minus zoom')" />
				<span class="picker__pin" aria-hidden="true">📍</span>
				<NcButton
					v-if="canLocate"
					class="picker__locate"
					:disabled="locating"
					@click="locate">
					<template #icon>
						<CrosshairsGps :size="20" />
					</template>
					{{ t('cloudink', 'Go to my location') }}
				</NcButton>
			</div>
			<p class="picker__status" role="status">
				{{ status }}
			</p>
		</template>
		<template #actions>
			<NcButton @click="$emit('close')">
				{{ t('cloudink', 'Cancel') }}
			</NcButton>
			<NcButton v-if="allowed" variant="primary" @click="take">
				{{ t('cloudink', 'Use this place') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<script>
import { getCanonicalLocale, t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import CrosshairsGps from 'vue-material-design-icons/CrosshairsGps.vue'
import { fetchPlaceName, fetchPlaces } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { canLocate, currentPosition, pickerStart, roundDegrees, samePosition } from '../utils/places.js'
import { services } from '../utils/services.js'
import { createMap } from '../utils/tiles.js'

import 'leaflet/dist/leaflet.css'

/** Wait for the map to come to rest before asking where it is */
const SETTLE_MS = 800

export default {
	name: 'PlacePicker',
	components: { CrosshairsGps, NcButton, NcDialog },

	props: {
		// {lat, lon} already chosen, or null
		start: {
			type: Object,
			default: null,
		},
	},

	emits: ['pick', 'close'],

	data() {
		return { locating: false, status: '' }
	},

	computed: {
		canLocate,
		services,

		settings() {
			return useSettingsStore()
		},

		// Whether map pictures may be loaded right now
		allowed() {
			return this.settings.map && !this.settings.mapStale
		},
	},

	watch: {
		// Agreed to here, or switched on or off in another tab
		allowed(on) {
			if (on) {
				this.draw()
			} else {
				this.removeMap()
			}
		},
	},

	mounted() {
		if (this.allowed) {
			this.draw()
		}
	},

	beforeUnmount() {
		this.gone = true
		this.removeMap()
	},

	methods: {
		// The same switch as in the settings: who agrees here also gets the map page
		allow() {
			return this.settings.update({ map: true })
		},

		removeMap() {
			this.unsay()
			this.observer?.disconnect()
			this.map?.remove()
			this.map = null
		},

		async draw() {
			// Ask before any picture is loaded: another tab or device may have
			// switched the map off
			const checked = await this.settings.refresh()
			if (this.gone) {
				return
			}
			if (!checked) {
				this.status = t('cloudink', 'The map could not be loaded. Try again later.')
				return
			}
			if (!this.allowed) {
				return
			}
			// Without a place of its own, start where the last one was
			let last = []
			if (!this.start) {
				try {
					last = await fetchPlaces()
				} catch (e) {
					console.error('Cloudink: could not load places', e)
				}
			}
			await this.$nextTick()
			if (this.gone || this.map || !this.allowed || !this.$refs.map) {
				return
			}
			const { center, zoom } = pickerStart(this.start, last)
			this.map = createMap(this.$refs.map).setView(center, zoom)
			// The pin stays in the middle; a click brings that point under it
			this.map.on('click', ({ latlng }) => {
				this.unsay()
				this.map.panTo(latlng)
			})
			this.speakForKeyboard(this.$refs.map)
			// The dialog grows while it opens
			this.observer = new ResizeObserver(() => this.map.invalidateSize())
			this.observer.observe(this.$refs.map)
		},

		// Whoever uses the keyboard may not see the map: say what the pin is on.
		// With the mouse nothing is asked, the map itself shows it.
		speakForKeyboard(element) {
			// Opening the map moves nothing: nobody is asked, the position is read out
			element.addEventListener('focus', () => {
				if (element.matches(':focus-visible')) {
					this.unsay()
					this.status = t('cloudink', 'Pin at {position}', { position: this.position() }, { escape: false })
				}
			})
			element.addEventListener('keydown', (event) => {
				// With these held, or on a button in the map, the map does not move
				if (event.target === element && event.key.startsWith('Arrow') && !event.altKey && !event.ctrlKey && !event.metaKey) {
					this.byKey = true
				}
			})
			// Mouse, finger and wheel: nothing is asked for them
			element.addEventListener('pointerdown', () => this.unsay())
			element.addEventListener('wheel', () => this.unsay(), { passive: true })
			// A key press counts for the one move it causes, not for later ones
			this.map.on('moveend', () => {
				if (this.byKey) {
					this.byKey = false
					this.sayLater()
				}
			})
		},

		sayLater() {
			clearTimeout(this.timer)
			this.timer = setTimeout(this.say, SETTLE_MS)
		},

		// What was said no longer holds once the map is moved by hand
		unsay() {
			clearTimeout(this.timer)
			this.byKey = false
			this.round = (this.round ?? 0) + 1
			this.status = ''
		},

		// Where the pin is, in words
		position() {
			const { lat, lng } = this.map.getCenter().wrap()
			const number = new Intl.NumberFormat(getCanonicalLocale(), { maximumFractionDigits: 3 })
			return t('cloudink', 'latitude {lat}, longitude {lon}', { lat: number.format(lat), lon: number.format(lng) }, { escape: false })
		},

		async say() {
			const { lat, lng } = this.map.getCenter().wrap()
			const position = this.position()
			const round = (this.round ?? 0) + 1
			this.round = round
			let place = null
			try {
				place = await fetchPlaceName({ lat, lon: lng })
			} catch (e) {
				console.error('Cloudink: no name for the pin', e)
			}
			// The map has moved on in the meantime
			if (this.gone || round !== this.round) {
				return
			}
			this.status = place
				? t('cloudink', 'Pin on {place}, {position}', { place, position }, { escape: false })
				: t('cloudink', 'Pin at {position}', { position }, { escape: false })
		},

		// Only moves the map: the place is taken with the button below
		async locate() {
			this.locating = true
			this.status = t('cloudink', 'Looking for your location …')
			try {
				const { lat, lon } = await currentPosition()
				if (!this.gone) {
					this.status = ''
					this.map?.setView([lat, lon], Math.max(this.map.getZoom(), 16))
					this.sayLater()
				}
			} catch (e) {
				console.error('Cloudink: no location', e)
				this.status = t('cloudink', 'Your location is not available. You can move the map yourself.')
			} finally {
				this.locating = false
			}
		},

		take() {
			if (!this.map) {
				return
			}
			const { lat, lng } = this.map.getCenter().wrap()
			// Rounded as the server stores it: about a metre
			const position = { lat: roundDegrees(lat), lon: roundDegrees(lng) }
			// Not moved means the same place, so that its weather stays
			const { start } = this
			this.$emit('pick', samePosition(start, position) ? { lat: start.lat, lon: start.lon } : position)
		},
	},
}
</script>

<style scoped lang="scss">
.picker__consent {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 12px;
	padding-bottom: 12px;
}

.picker__hint {
	margin: 0 0 8px;
	color: var(--color-text-maxcontrast);
}

.picker__frame {
	position: relative;
	// keeps the map's controls below the dialog's own buttons
	isolation: isolate;
}

.picker__map {
	height: 55vh;
	min-height: 260px;
	border-radius: 12px;
}

.picker__locate {
	position: absolute !important;
	z-index: 1000;
	top: 10px;
	right: 10px;
	box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}

.picker__status {
	min-height: 20px;
	margin: 6px 0 0;
	color: var(--color-text-maxcontrast);
}

.picker__pin {
	position: absolute;
	z-index: 1000;
	top: 50%;
	left: 50%;
	// the tip of the pin marks the middle
	transform: translate(-50%, -92%);
	font-size: 34px;
	line-height: 1;
	pointer-events: none;
}
</style>
