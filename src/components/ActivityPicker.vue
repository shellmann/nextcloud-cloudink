<template>
	<div
		v-if="offered.length"
		class="activities"
		role="group"
		:aria-label="t('cloudink', 'What did you do?')">
		<button
			v-for="activity in shown"
			:key="activity.id"
			type="button"
			class="lb-pill activities__chip"
			:class="{ 'activities__chip--on': modelValue.includes(activity.id) }"
			:aria-pressed="modelValue.includes(activity.id)"
			@click="toggle(activity.id)">
			<span aria-hidden="true">{{ activity.icon }}</span>
			{{ activityName(activity) }}
		</button>
		<button
			type="button"
			class="activities__more"
			:aria-expanded="open"
			@click="open = !open">
			{{ moreText }}
		</button>
	</div>
</template>

<script>
import { t } from '@nextcloud/l10n'
import { useSettingsStore } from '../stores/settings.js'
import { activityName, offeredActivities } from '../utils/activities.js'

export default {
	name: 'ActivityPicker',

	props: {
		// ids of the day
		modelValue: {
			type: Array,
			required: true,
		},
	},

	emits: ['update:modelValue'],

	data() {
		return { open: false }
	},

	computed: {
		offered() {
			return offeredActivities(useSettingsStore().activities, this.modelValue)
		},

		// Closed, only what was chosen is in sight
		shown() {
			return this.open ? this.offered : this.offered.filter((activity) => this.modelValue.includes(activity.id))
		},

		moreText() {
			if (this.open) {
				return t('cloudink', 'Done')
			}
			return this.modelValue.length ? t('cloudink', '+ Activity') : t('cloudink', '+ What did you do?')
		},
	},

	methods: {
		activityName,

		toggle(id) {
			const next = this.modelValue.includes(id)
				? this.modelValue.filter((other) => other !== id)
				: [...this.modelValue, id]
			this.$emit('update:modelValue', next)
		},
	},
}
</script>

<style scoped lang="scss">
.activities {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	margin-top: 14px;
}

.cloudink .activities__more {
	min-height: 34px;
	margin: 0;
	padding: 2px 14px;
	border: 1px dashed var(--j-border);
	border-radius: 999px;
	background: transparent;
	box-shadow: none;
	color: var(--j-text-soft);
	font: inherit;
	font-size: 14px;
	cursor: pointer;

	&:hover {
		background: var(--j-surface-soft);
	}
}

.activities__chip {
	min-height: 34px;
	padding: 2px 14px;
	font-size: 14px;
}

.cloudink .activities__chip.activities__chip--on {
	background-color: var(--j-highlight);
	color: var(--j-highlight-text);
	font-weight: 700;
}
</style>
