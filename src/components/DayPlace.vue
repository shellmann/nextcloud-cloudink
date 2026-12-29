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
				@keydown.enter.prevent="search">
			<!-- The field keeps the focus: nothing moves under the pointer -->
			<button
				v-if="searchable"
				type="button"
				class="lb-pill place__go"
				:disabled="!typed.trim()"
				@mousedown.prevent
				@click="search">
				{{ t('cloudink', 'Search place') }}
			</button>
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
				v-if="mapAvailable"
				type="button"
				class="lb-pill"
				@click="picking = true">
				{{ hasPosition || pending ? t('cloudink', 'Change on the map') : t('cloudink', 'Choose on the map') }}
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
				{{ t('cloudink', 'Press Enter or “Search place” to see suggestions.') }}
			</p>
		</template>
		<button
			v-else-if="!modelValue"
			ref="add"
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
		<!-- Suggestions appear by themselves: screen readers are told -->
		<span class="hidden-visually" role="status">{{ offered }}</span>

		<!-- Right below the new name: whether the pin of the old one still fits -->
		<fieldset v-if="pending" class="place__suggestions place__pin">
			<legend>{{ t('cloudink', 'Does the pin still fit?') }}</legend>
			<p id="cloudink-pin-why" class="place__hint">
				{{ t('cloudink', 'The name changed, so the pin may be somewhere else. Until you decide, the map and the weather do not use it.') }}
			</p>
			<div class="place__choices">
				<button
					type="button"
					class="lb-pill place__keep-pin"
					aria-describedby="cloudink-pin-why"
					@click="keepPin">
					{{ t('cloudink', 'Keep the pin') }}
				</button>
				<button
					type="button"
					class="lb-pill place__keep-name"
					aria-describedby="cloudink-pin-why"
					@click="keepName">
					{{ t('cloudink', 'Remove the pin') }}
				</button>
			</div>
		</fieldset>

		<p v-if="failed" class="place__failed" role="alert">
			{{ t('cloudink', 'The place search failed.') }}
			<button type="button" class="lb-pill place__retry" @click="retry">
				{{ retrying ? t('cloudink', 'Searching …') : t('cloudink', 'Try again') }}
			</button>
		</p>

		<!-- A typed name may be several places: the user says which -->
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
			<!-- With a pin that waits, the choice stands above already -->
			<div v-if="!pending" class="place__choices">
				<button
					v-if="hasPosition"
					type="button"
					class="lb-pill place__keep-pin"
					@click="keepPin">
					{{ t('cloudink', 'Keep the pin') }}
				</button>
				<button
					type="button"
					class="lb-pill place__keep-name"
					@click="keepName">
					{{ hasPosition ? t('cloudink', 'Remove the pin') : t('cloudink', 'Only keep the name') }}
				</button>
			</div>
		</fieldset>

		<PlacePicker
			v-if="picking"
			:start="hasPosition ? modelValue : modelValue?.pin ?? null"
			@pick="pick"
			@close="picking = false" />
	</div>
</template>

<script>
import { n, t } from '@nextcloud/l10n'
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
		return { editing: false, locating: false, picking: false, naming: false, status: '', typed: '', suggestions: [], places: null, failed: false, retrying: false }
	},

	computed: {
		canLocate,

		// Without a valid address there is no map to choose on
		mapAvailable() {
			return useSettingsStore().mapAvailable
		},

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

		// How many suggestions are there to choose from, '' for none
		offered() {
			const count = this.suggestions.length || this.own.length
			if (count) {
				return n('cloudink', '%n place to choose from below', '%n places to choose from below', count)
			}
			return this.pending ? t('cloudink', 'Does the pin still fit?') : ''
		},

		hasPosition() {
			return this.modelValue?.lat !== undefined
		},

		// The place got another name and its pin waits for the user's yes. It is
		// part of the day, so the question is there again after leaving
		pending() {
			return Boolean(this.modelValue?.pin)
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
			const before = this.latest
			if (name === (before?.name ?? '')) {
				return
			}
			const { lat, lon, pin: aside, ...rest } = before ?? {}
			const pin = lat === undefined ? aside : { lat, lon }
			let place = { ...rest, name, auto: false }
			if (!name) {
				delete place.name
			}
			if (pin && name && before.name) {
				// The new name may be another place: until the user says so, the
				// pin is used neither for the map nor for the weather
				place.pin = pin
			} else if (pin) {
				place = { ...place, ...pin }
			}
			this.clearOffers()
			this.update(place.name || place.lat !== undefined ? place : null)
		},

		done() {
			this.setName(this.typed)
			this.editing = false
			this.focusSummary()
		},

		// Enter asks for suggestions; nothing else sends the name anywhere
		search() {
			this.done()
			this.suggest()
		},

		// Also an answer still on its way no longer counts
		clearOffers() {
			this.status = ''
			this.suggestions = []
			this.failed = false
			this.retrying = false
			this.searching = null
			this.round = (this.round ?? 0) + 1
		},

		keepPin() {
			const pin = this.latest?.pin
			this.clearOffers()
			this.editing = false
			if (pin) {
				this.update({ name: this.latest.name, auto: false, lat: pin.lat, lon: pin.lon })
			}
			this.focusSummary()
		},

		// Without position, and so without weather of another place
		keepName() {
			this.clearOffers()
			this.editing = false
			if (this.latest?.lat !== undefined || this.latest?.pin) {
				this.update({ name: this.latest.name, auto: false })
			}
			this.focusSummary()
		},

		// What had the focus is gone: on to the place's own button, unless the
		// user is already somewhere else
		focusSummary() {
			this.$nextTick(() => {
				const active = document.activeElement
				if (!active || active === document.body || this.$el.contains(active)) {
					(this.$refs.change ?? this.$refs.add)?.focus()
				}
			})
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
			const round = this.round ?? 0
			try {
				const near = before.lat !== undefined
					? before
					: before.pin ?? newestPlace(await this.loadPlaces())
				const places = await searchPlaces(name, near)
				// Meanwhile answered, renamed, moved or left
				const now = this.latest
				if (this.gone || round !== (this.round ?? 0) || now?.name !== name || now.lat !== before.lat || now.lon !== before.lon) {
					return
				}
				this.suggestions = places
				this.failed = false
				if (places.length === 0 && now.lat === undefined && !now.pin) {
					this.status = t('cloudink', 'No place is called so. You can choose it on the map.')
				}
			} catch (e) {
				console.error('Cloudink: no places for the name', e)
				if (!this.gone && round === (this.round ?? 0) && this.latest?.name === name) {
					this.failed = true
				}
			} finally {
				if (round === (this.round ?? 0)) {
					this.searching = null
				}
			}
		},

		// The button stays while it asks, so that the focus is not lost
		async retry() {
			this.retrying = true
			await this.suggest()
			this.retrying = false
			if (!this.failed) {
				this.focusSummary()
			}
		},

		// The pin, and with it the weather, goes to the chosen place
		take({ lat, lon, name }) {
			this.clearOffers()
			this.editing = false
			this.typed = name
			this.update({ lat, lon, name, auto: false })
			this.focusSummary()
		},

		remove() {
			this.editing = false
			this.clearOffers()
			this.update(null)
			this.focusSummary()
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
			this.clearOffers()
			this.editing = false
			this.update(place)
			this.focusSummary()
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

.place__pin legend {
	font-weight: 700;
	color: var(--j-text);
}

.place__choices {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.place__failed {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	width: 100%;
	margin: 0;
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
