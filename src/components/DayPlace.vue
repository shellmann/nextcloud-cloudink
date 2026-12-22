<template>
	<div class="place">
		<template v-if="editing">
			<span class="place__symbol" aria-hidden="true">📍</span>
			<input
				ref="name"
				type="text"
				class="place__name"
				maxlength="120"
				:value="modelValue?.name ?? ''"
				:placeholder="t('cloudink', 'Where were you?')"
				:aria-label="t('cloudink', 'Place')"
				@change="setName($event.target.value)"
				@keydown.enter="done($event.target.value)">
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
				@click="editing = false">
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
import { fetchPlaceName } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { canLocate, currentPosition } from '../utils/places.js'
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
		return { editing: false, locating: false, picking: false, naming: false, status: '' }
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
	},

	mounted() {
		this.latest = this.modelValue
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
			this.editing = true
			this.$nextTick(() => this.$refs.name?.focus())
		},

		update(place) {
			this.latest = place
			this.$emit('update:modelValue', place)
		},

		setName(value) {
			const name = value.trim()
			if (name === (this.latest?.name ?? '')) {
				return
			}
			const place = { ...this.latest, name, auto: false }
			if (!name) {
				delete place.name
			}
			this.update(place.name || place.lat !== undefined ? place : null)
		},

		done(value) {
			this.setName(value)
			this.editing = false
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

		// A new position: a name of the user's own stays, a looked up one does not
		choose(position) {
			const own = this.latest?.auto !== true && this.latest?.name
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
