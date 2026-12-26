<template>
	<div class="place">
		<template v-if="editing">
			<span class="place__symbol" aria-hidden="true">📍</span>
			<input
				ref="name"
				v-model="typed"
				type="text"
				class="place__name"
				maxlength="120"
				:placeholder="t('cloudink', 'Where were you?')"
				:aria-label="t('cloudink', 'Place')"
				@change="setName(typed)"
				@keydown.enter="done">
			<button
				v-if="canLocate"
				type="button"
				class="lb-pill"
				:disabled="locating"
				@click="locate">
				{{ t('cloudink', 'Use my current location') }}
			</button>
			<button
				type="button"
				class="lb-pill"
				@click="picking = true">
				{{ hasPosition ? t('cloudink', 'Change on the map') : t('cloudink', 'Choose on the map') }}
			</button>
			<button
				v-if="modelValue"
				type="button"
				class="lb-pill"
				@click="remove">
				{{ t('cloudink', 'Remove place') }}
			</button>
			<button
				type="button"
				class="lb-pill"
				@click="done">
				{{ t('cloudink', 'Done') }}
			</button>
		</template>
		<button
			v-else-if="!modelValue"
			type="button"
			class="lb-pill"
			@click="open">
			📍 {{ t('cloudink', 'Add place') }}
		</button>

		<!-- One quiet line: where it was, and how the weather was there -->
		<p v-if="modelValue || weather" class="place__summary">
			<span v-if="!editing && modelValue" class="place__where">
				<span aria-hidden="true">📍</span>
				{{ label }}
			</span>
			<span v-if="weather" class="place__weather">
				<span aria-hidden="true">{{ sky.symbol }}</span>
				{{ sky.text }}
			</span>
			<button
				v-if="!editing && modelValue"
				type="button"
				class="lb-pill place__change"
				:aria-label="t('cloudink', 'Change place')"
				@click="open">
				{{ t('cloudink', 'Change') }}
			</button>
		</p>
		<span class="place__status" role="status">{{ status }}</span>

		<PlacePicker
			v-if="picking"
			:start="hasPosition ? modelValue : null"
			@pick="pick"
			@close="picking = false" />
	</div>
</template>

<script>
import { t } from '@nextcloud/l10n'
import { defineAsyncComponent } from 'vue'
import { fetchPlaceName, fetchPlacePosition, fetchPlaces } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { canLocate, currentPosition, distanceKm, newestPlace, samePosition } from '../utils/places.js'
import { describeWeather } from '../utils/weather.js'

/** Within this distance the position of a day is more exact than that of a town's name */
const SAME_AREA_KM = 5

export default {
	name: 'DayPlace',
	components: {
		// The map library is large and only loaded when somebody wants the map
		PlacePicker: defineAsyncComponent(() => import('./PlacePicker.vue')),
	},

	props: {
		// {lat?, lon?, name?, auto?} or null. auto: the name was looked up (true)
		// or the user decided on it (false)
		modelValue: {
			type: Object,
			default: null,
		},

		weather: {
			type: Object,
			default: null,
		},
	},

	emits: ['update:modelValue'],

	data() {
		return { editing: false, locating: false, picking: false, naming: false, status: '', typed: '' }
	},

	computed: {
		canLocate,

		hasPosition() {
			return this.modelValue?.lat !== undefined
		},

		// The name of the place, or its coordinates as long as there is none
		label() {
			if (this.modelValue.name) {
				return this.modelValue.name
			}
			if (this.naming) {
				return t('cloudink', 'Looking up the place …')
			}
			return this.hasPosition
				? `${this.modelValue.lat.toFixed(3)}, ${this.modelValue.lon.toFixed(3)}`
				: ''
		},

		sky() {
			return describeWeather(this.weather)
		},
	},

	watch: {
		modelValue(value) {
			this.latest = value
		},

		// A new name shows in the field, but never over text being typed there
		'modelValue.name': function(name, before) {
			if (this.typed === (before ?? '')) {
				this.typed = name ?? ''
			}
		},
	},

	mounted() {
		this.latest = this.modelValue
		this.typed = this.modelValue?.name ?? ''
		// A position saved before there were names
		if (this.hasPosition && !this.modelValue.name && this.modelValue.auto === undefined) {
			this.lookUp(this.modelValue)
		}
	},

	beforeUnmount() {
		this.gone = true
	},

	methods: {
		open() {
			this.typed = this.latest?.name ?? ''
			this.editing = true
			this.$nextTick(() => this.$refs.name?.focus())
		},

		update(place) {
			this.latest = place
			this.$emit('update:modelValue', place)
		},

		setName(value) {
			const name = value.trim()
			this.typed = name
			if (name === (this.latest?.name ?? '')) {
				return
			}
			const place = { ...this.latest, name, auto: false }
			if (!name) {
				delete place.name
			}
			this.status = ''
			this.update(place.name || place.lat !== undefined ? place : null)
			this.findPosition()
		},

		done() {
			this.setName(this.typed)
			// Also for a name that was saved without a position
			if (this.latest?.lat === undefined) {
				this.findPosition()
			}
			this.editing = false
		},

		// A typed name of a village or town takes the pin, and with it the weather, there
		async findPosition() {
			const before = this.latest
			const name = before?.name
			// The same service as the map
			if (!name || !useSettingsStore().map || this.finding === name) {
				return
			}
			this.finding = name
			try {
				const near = before.lat !== undefined
					? before
					: newestPlace(await fetchPlaces().catch(() => []))
				const found = await fetchPlacePosition(name, near)
				const now = this.latest
				// Meanwhile renamed, moved or left
				if (this.gone || now?.name !== name || now.lat !== before.lat || now.lon !== before.lon) {
					return
				}
				if (!found) {
					if (now.lat === undefined) {
						this.status = t('cloudink', 'No place is called so. You can choose it on the map.')
					}
				} else if (now.lat === undefined || distanceKm(now, found) > SAME_AREA_KM) {
					this.update({ ...now, ...found })
					this.status = t('cloudink', 'The pin is now on {name}.', { name }, { escape: false })
				}
			} catch (e) {
				console.error('Cloudink: no position for the name', e)
			} finally {
				if (this.finding === name) {
					this.finding = null
				}
			}
		},

		remove() {
			this.editing = false
			this.status = ''
			this.update(null)
		},

		pick(position) {
			this.picking = false
			this.choose(position)
		},

		async locate() {
			this.locating = true
			this.status = t('cloudink', 'Looking for your location …')
			try {
				this.choose(await currentPosition())
			} catch (e) {
				console.error('Cloudink: no location', e)
				this.status = t('cloudink', 'Your location is not available. You can type the name of the place.')
			} finally {
				this.locating = false
			}
		},

		// A new position brings its own name. A name of the user's own only stays
		// with the spot it was given for, or gets its first position.
		choose(position) {
			const before = this.latest
			const own = before?.auto !== true
				&& (before?.lat === undefined || samePosition(before, position))
				&& before?.name
			const place = { ...position, ...(own && { name: own, auto: false }) }
			this.status = ''
			this.editing = false
			this.update(place)
			if (!own) {
				this.lookUp(place)
			}
		},

		async lookUp({ lat, lon }) {
			// The name comes from the same service as the map
			if (!useSettingsStore().map) {
				return
			}
			this.naming = true
			try {
				const name = await fetchPlaceName({ lat, lon })
				const now = this.latest
				if (name && !this.gone && now?.lat === lat && now.lon === lon && !now.name) {
					this.update({ ...now, name, auto: true })
				}
			} catch (e) {
				console.error('Cloudink: no name for the place', e)
			} finally {
				this.naming = false
			}
		},
	},
}
</script>

<style scoped lang="scss">
.place {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	margin-top: 14px;
	font-size: 14px;
}

.place .place__name {
	flex: 1;
	min-width: 160px;
	margin: 0;
	border-radius: 999px;
	background: var(--j-surface);
	color: var(--j-text);
}

.place__summary {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 16px;
	width: 100%;
	margin: 0;
}

.place__where {
	font-weight: 700;
	color: var(--j-text);
}

.place__weather,
.place__status {
	color: var(--j-text-soft);
}

.cloudink .place__change {
	min-height: 28px;
	padding: 1px 12px;
	font-size: 13px;
}
</style>
