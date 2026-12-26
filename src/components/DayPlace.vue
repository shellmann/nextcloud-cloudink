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
				:aria-describedby="searchable ? 'cloudink-place-hint' : undefined"
				:enterkeyhint="searchable ? 'search' : 'done'"
				@blur="leave"
				@keydown.enter="done">
			<!-- Places written down before, without asking anyone. They keep the
				focus in the field, so that a half typed name is not taken. -->
			<fieldset
				v-if="own.length"
				ref="own"
				class="place__suggestions place__own"
				@focusout="leaveOwn">
				<legend>{{ t('cloudink', 'Your places') }}</legend>
				<button
					v-for="known in own"
					:key="`${known.name},${known.lat},${known.lon}`"
					type="button"
					class="place__suggestion"
					@mousedown.prevent
					@click="take(known)">
					<span class="place__suggestion-name">📍 {{ known.name }}</span>
				</button>
			</fieldset>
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
			<p v-if="searchable" id="cloudink-place-hint" class="place__hint">
				{{ t('cloudink', 'Press Enter to see suggestions.') }}
			</p>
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
				ref="change"
				type="button"
				class="lb-pill place__change"
				:aria-label="t('cloudink', 'Change place')"
				@click="open">
				{{ t('cloudink', 'Change') }}
			</button>
		</p>
		<span class="place__status" role="status">{{ status }}</span>

		<!-- A typed name may be several places: the user says which one -->
		<fieldset v-if="suggestions.length" class="place__suggestions place__search">
			<legend>{{ t('cloudink', 'Which place do you mean?') }}</legend>
			<button
				v-for="suggestion in suggestions"
				:key="`${suggestion.lat},${suggestion.lon}`"
				type="button"
				class="place__suggestion"
				@click="take(suggestion)">
				<span class="place__suggestion-name">📍 {{ suggestion.name }}</span>
				<span class="place__suggestion-detail">{{ suggestion.detail }}</span>
			</button>
			<button
				type="button"
				class="lb-pill"
				@click="suggestions = []">
				{{ t('cloudink', 'Only keep the name') }}
			</button>
		</fieldset>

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
import { fetchPlaceName, fetchPlaces, searchPlaces } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { canLocate, currentPosition, matchingPlaces, newestPlace, samePosition } from '../utils/places.js'
import { describeWeather } from '../utils/weather.js'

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
		return { editing: false, locating: false, picking: false, naming: false, status: '', typed: '', suggestions: [], places: null }
	},

	computed: {
		canLocate,

		// Whether typed names can be looked up, which the map's permission covers
		searchable() {
			return useSettingsStore().map
		},

		// Own places for what is being typed; none for the name the day has
		own() {
			const typed = this.typed.trim()
			return this.editing && typed !== (this.modelValue?.name ?? '')
				? matchingPlaces(this.places ?? [], typed)
				: []
		},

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
			this.loadPlaces()
			this.$nextTick(() => this.$refs.name?.focus())
		},

		async loadPlaces() {
			if (!this.places) {
				this.places = await fetchPlaces().catch(() => null)
			}
			return this.places ?? []
		},

		// Leaving the field takes the name, unless the way leads to an own place
		leave({ relatedTarget }) {
			if (!this.$refs.own?.contains(relatedTarget)) {
				this.setName(this.typed)
			}
		},

		leaveOwn({ relatedTarget }) {
			if (relatedTarget !== this.$refs.name && !this.$refs.own?.contains(relatedTarget)) {
				this.setName(this.typed)
			}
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
			this.suggestions = []
			this.update(place.name || place.lat !== undefined ? place : null)
			this.suggest()
		},

		done() {
			this.setName(this.typed)
			// Also for a name that was saved without a position
			if (this.latest?.lat === undefined) {
				this.suggest()
			}
			this.editing = false
		},

		// Offers the villages and towns a typed name may mean
		async suggest() {
			const before = this.latest
			const name = before?.name
			// The same service as the map
			if (!name || !useSettingsStore().map || this.searching === name) {
				return
			}
			this.searching = name
			try {
				const near = before.lat !== undefined
					? before
					: newestPlace(await this.loadPlaces())
				const places = await searchPlaces(name, near)
				// Meanwhile renamed, moved or left
				const now = this.latest
				if (this.gone || now?.name !== name || now.lat !== before.lat || now.lon !== before.lon) {
					return
				}
				this.suggestions = places
				if (places.length === 0 && now.lat === undefined) {
					this.status = t('cloudink', 'No place is called so. You can choose it on the map.')
				}
			} catch (e) {
				console.error('Cloudink: no places for the name', e)
			} finally {
				if (this.searching === name) {
					this.searching = null
				}
			}
		},

		// The pin, and with it the weather, goes to the chosen place
		take({ lat, lon, name }) {
			this.suggestions = []
			this.status = ''
			this.editing = false
			this.typed = name
			this.update({ lat, lon, name, auto: false })
			this.$nextTick(() => this.$refs.change?.focus())
		},

		remove() {
			this.editing = false
			this.status = ''
			this.suggestions = []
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
			this.suggestions = []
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

.place__suggestions {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 6px;
	width: 100%;
	margin: 0;
	padding: 0;
	border: 0;
}

.place__hint {
	width: 100%;
	margin: 0;
	font-size: 13px;
	color: var(--j-text-soft);
}

.place__suggestions legend {
	margin-bottom: 6px;
	color: var(--j-text-soft);
}

.cloudink .place__suggestion {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	width: 100%;
	margin: 0;
	padding: 6px 14px;
	border-radius: 12px;
	background: var(--j-surface);
	color: var(--j-text);
	text-align: start;
}

.place__suggestion-name {
	font-weight: 700;
}

.place__suggestion-detail {
	font-weight: normal;
	font-size: 13px;
	color: var(--j-text-soft);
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
