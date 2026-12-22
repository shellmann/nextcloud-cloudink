<template>
	<div class="mood-picker">
		<div :id="labelId" class="mood-picker__label">
			{{ t('cloudink', 'How are you today?') }}
		</div>
		<div class="mood-picker__row">
			<div class="mood-picker__faces" role="group" :aria-labelledby="labelId">
				<button
					v-for="mood in moods"
					:key="mood.value"
					type="button"
					class="mood-face"
					:class="[`mood-face--${mood.value}`, { 'mood-face--active': modelValue === mood.value }]"
					:aria-pressed="modelValue === mood.value ? 'true' : 'false'"
					:aria-label="mood.label()"
					:title="mood.label()"
					@click="toggle(mood.value)">
					<component :is="mood.icon" :size="28" />
				</button>
			</div>
			<input
				class="mood-picker__word"
				type="text"
				maxlength="40"
				:value="word"
				:placeholder="t('cloudink', 'In one word')"
				:aria-label="t('cloudink', 'Your mood in one word')"
				@input="$emit('update:word', $event.target.value)">
		</div>
	</div>
</template>

<script>
import { MOODS } from '../utils/mood.js'

let uid = 0

export default {
	name: 'MoodPicker',
	props: {
		modelValue: {
			type: Number,
			default: null,
		},

		word: {
			type: String,
			default: '',
		},
	},

	emits: ['update:modelValue', 'update:word'],

	data() {
		uid++
		return {
			moods: MOODS,
			labelId: `cloudink-mood-label-${uid}`,
		}
	},

	methods: {
		toggle(value) {
			// Tapping the chosen face again clears the mood
			this.$emit('update:modelValue', this.modelValue === value ? null : value)
		},
	},
}
</script>

<style scoped lang="scss">
.mood-picker__label {
	margin-bottom: 8px;
	font-size: 14px;
	color: var(--j-text-soft);
}

.mood-picker__row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
}

.mood-picker__faces {
	display: flex;
	gap: 8px;
}

.mood-face {
	display: flex;
	margin: 0;
	min-height: 48px;
	box-shadow: none;
	align-items: center;
	justify-content: center;
	width: 48px;
	height: 48px;
	padding: 0;
	border: none;
	border-radius: 50%;
	cursor: pointer;
	transition: transform 0.15s ease, background-color 0.15s ease;
}

// Calm until chosen: only the picked face shows its colour
.cloudink .mood-face {
	background-color: var(--j-surface);
	color: var(--j-text-soft);

	&:hover {
		transform: scale(1.06);
		background-color: var(--j-surface-soft);
	}

	@for $i from 1 through 5 {
		&.mood-face--#{$i}.mood-face--active {
			background-color: var(--j-mood-#{$i}-bg);
			color: var(--j-mood-#{$i}-fg);
			transform: scale(1.08);
		}
	}
}

.mood-picker__word {
	flex: 1;
	box-shadow: none;
	min-width: 140px;
	height: 40px;
	margin: 0;
	padding: 0 16px;
	border: 1px solid var(--j-border);
	border-radius: 999px;
	background: var(--j-surface);
	color: var(--j-text);
	font: inherit;

	&::placeholder {
		color: var(--j-text-faint);
	}
}
</style>
