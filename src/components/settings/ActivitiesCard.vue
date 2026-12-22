<template>
	<div>
		<NcCheckboxRadioSwitch
			type="switch"
			:modelValue="store.askActivities"
			@update:modelValue="store.update({ askActivities: $event })">
			{{ t('cloudink', 'Ask what I did') }}
		</NcCheckboxRadioSwitch>

		<ul v-if="store.askActivities" class="list">
			<li v-for="activity in visible" :key="activity.id" class="settings__row">
				<input
					type="text"
					class="list__icon"
					maxlength="8"
					:value="activity.icon"
					:aria-label="t('cloudink', 'Icon for {name}', { name: activityName(activity) }, { escape: false })"
					@change="change(activity, { icon: $event.target.value })">
				<input
					type="text"
					class="list__name"
					maxlength="30"
					:value="activityName(activity)"
					:aria-label="t('cloudink', 'Name of the activity')"
					@change="rename(activity, $event)">
				<button
					type="button"
					class="lb-pill"
					:title="t('cloudink', 'Remove')"
					:aria-label="t('cloudink', 'Remove {name}', { name: activityName(activity) }, { escape: false })"
					@click="change(activity, { hidden: true })">
					✕
				</button>
			</li>
		</ul>

		<form v-if="store.askActivities" class="settings__row" @submit.prevent="add">
			<input
				v-model="icon"
				type="text"
				class="list__icon"
				maxlength="8"
				:aria-label="t('cloudink', 'Icon for the new activity')">
			<input
				v-model="name"
				type="text"
				class="list__name"
				maxlength="30"
				:placeholder="t('cloudink', 'New activity')"
				:aria-label="t('cloudink', 'New activity')">
			<button type="submit" class="lb-pill" :disabled="!name.trim()">
				{{ t('cloudink', 'Add') }}
			</button>
		</form>

		<p class="settings__hint">
			{{ t('cloudink', 'The statistics show which activities go with good days. Removed ones stay with your old entries.') }}
		</p>
		<div v-if="store.askActivities && removed.length" class="settings__row">
			<span class="settings__hint">{{ t('cloudink', 'Removed:') }}</span>
			<button
				v-for="activity in removed"
				:key="activity.id"
				type="button"
				class="lb-pill"
				:aria-label="t('cloudink', 'Bring back {name}', { name: activityName(activity) }, { escape: false })"
				@click="change(activity, { hidden: false })">
				{{ activity.icon }} {{ activityName(activity) }}
			</button>
		</div>
	</div>
</template>

<script>
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import { useSettingsStore } from '../../stores/settings.js'
import { activityName, newId } from '../../utils/activities.js'

export default {
	name: 'ActivitiesCard',
	components: { NcCheckboxRadioSwitch },

	data() {
		return { icon: '⭐', name: '' }
	},

	computed: {
		store() {
			return useSettingsStore()
		},

		visible() {
			return this.store.activities.filter((a) => !a.hidden)
		},

		removed() {
			return this.store.activities.filter((a) => a.hidden)
		},
	},

	methods: {
		activityName,

		change(activity, patch) {
			this.store.update({
				activities: this.store.activities.map((a) => (a.id === activity.id ? { ...a, ...patch } : a)),
			})
		},

		rename(activity, event) {
			const name = event.target.value.trim()
			if (!name) {
				// Keep the old one
				event.target.value = activityName(activity)
				return
			}
			this.change(activity, { name })
		},

		add() {
			const name = this.name.trim()
			if (!name) {
				return
			}
			this.store.update({
				activities: [...this.store.activities, { id: newId('a'), icon: this.icon.trim(), name, hidden: false }],
			})
			this.name = ''
			this.icon = '⭐'
		},
	},
}
</script>

<style scoped lang="scss">
.list {
	margin: 0;
	padding: 0;
	list-style: none;
}

.settings__row .list__icon {
	width: 4em;
	margin: 0;
	text-align: center;
}

.settings__row .list__name {
	// Stays next to symbol and remove button on a narrow phone
	flex: 1 1 8em;
	width: 8em;
	min-width: 0;
	margin: 0;
}
</style>
