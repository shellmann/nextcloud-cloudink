<template>
	<div class="lock">
		<p class="lock__what">
			{{ t('cloudink', 'The PIN only keeps curious eyes off this page. It is not encryption and does not protect your data from server administrators or anyone with technical access.') }}
		</p>
		<p>
			{{ t('cloudink', 'It is asked for when you open Cloudink and after a time without input. Nothing you wrote is lost when the page locks. Photos and voice notes stay visible in Files.') }}
		</p>
		<p class="lock__state">
			{{ store.enabled ? t('cloudink', 'The PIN lock is on.') : t('cloudink', 'The PIN lock is off.') }}
		</p>

		<form class="lock__form" novalidate @submit.prevent="save">
			<template v-if="store.enabled">
				<label for="cloudink-pin-current">{{ t('cloudink', 'Current PIN') }}</label>
				<input
					id="cloudink-pin-current"
					ref="current"
					v-model="current"
					type="password"
					inputmode="numeric"
					autocomplete="off"
					maxlength="12">
			</template>
			<label for="cloudink-pin-new">{{ store.enabled ? t('cloudink', 'New PIN (leave empty to keep it)') : t('cloudink', 'PIN (4 to 12 digits)') }}</label>
			<input
				id="cloudink-pin-new"
				ref="pin"
				v-model="pin"
				type="password"
				inputmode="numeric"
				autocomplete="off"
				maxlength="12">
			<label for="cloudink-pin-repeat">{{ t('cloudink', 'Repeat the PIN') }}</label>
			<input
				id="cloudink-pin-repeat"
				ref="repeat"
				v-model="repeat"
				type="password"
				inputmode="numeric"
				autocomplete="off"
				maxlength="12">
			<label for="cloudink-pin-after">{{ t('cloudink', 'Lock without input after') }}</label>
			<select id="cloudink-pin-after" v-model.number="after">
				<option v-for="minutes in CHOICES" :key="minutes" :value="minutes">
					{{ n('cloudink', '%n minute', '%n minutes', minutes) }}
				</option>
			</select>

			<p class="lock__message" role="alert">
				{{ message }}
			</p>
			<div class="lock__actions">
				<button type="submit" class="lb-pill" :disabled="busy">
					{{ store.enabled ? t('cloudink', 'Save') : t('cloudink', 'Set PIN') }}
				</button>
				<template v-if="store.enabled">
					<button
						type="button"
						class="lb-pill lock__now"
						@click="store.lockAll()">
						{{ t('cloudink', 'Lock now') }}
					</button>
					<button
						type="button"
						class="lb-pill lock__off"
						:disabled="busy"
						@click="remove">
						{{ t('cloudink', 'Switch the lock off') }}
					</button>
				</template>
			</div>
		</form>
	</div>
</template>

<script>
import { showSuccess } from '@nextcloud/dialogs/toast'
import { t } from '@nextcloud/l10n'
import { removeLock, saveLock } from '../api.js'
import { useLockStore } from '../stores/lock.js'
import { pinError } from '../utils/lockErrors.js'

export default {
	name: 'LockSettings',

	data() {
		const store = useLockStore()
		return { current: '', pin: '', repeat: '', after: store.after, busy: false, message: '', CHOICES: [1, 5, 15, 30, 60] }
	},

	computed: {
		store() {
			return useLockStore()
		},
	},

	watch: {
		'store.after': function(after) {
			this.after = after
		},
	},

	methods: {
		// What is wrong with the form, and the field it is about
		problem() {
			const { enabled } = this.store
			if (enabled && !this.current) {
				return [t('cloudink', 'Enter the current PIN.'), 'current']
			}
			if ((this.pin || !enabled) && !/^\d{4,12}$/.test(this.pin)) {
				return [t('cloudink', 'A PIN has 4 to 12 digits.'), 'pin']
			}
			if (this.pin !== this.repeat) {
				return [t('cloudink', 'The two PINs are not the same.'), 'repeat']
			}
			return null
		},

		async save() {
			const problem = this.problem()
			if (problem) {
				this.message = problem[0]
				this.$refs[problem[1]].focus()
				return
			}
			await this.send(() => saveLock({
				...(this.pin && { pin: this.pin }),
				...(this.store.enabled && { current: this.current }),
				after: this.after,
			}))
		},

		async remove() {
			if (!this.current) {
				this.message = t('cloudink', 'Enter the current PIN.')
				this.$refs.current.focus()
				return
			}
			await this.send(() => removeLock(this.current))
		},

		async send(request) {
			this.busy = true
			this.message = ''
			try {
				this.store.changed(await request())
				this.current = this.pin = this.repeat = ''
				showSuccess(t('cloudink', 'Saved'))
			} catch (e) {
				console.error('Cloudink: could not change the PIN lock', e)
				this.message = pinError(e).text
				this.current = ''
			} finally {
				this.busy = false
			}
		},
	},
}
</script>

<style scoped lang="scss">
.lock__what {
	font-weight: 700;
}

.lock__form {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 6px;

	input,
	select {
		width: 220px;
		max-width: 100%;
		margin: 0;
	}
}

.lock__message {
	min-height: 20px;
	margin: 0;
	color: var(--j-question);
}

.lock__actions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}
</style>
