<template>
	<div class="local">
		<p>
			<button
				ref="start"
				type="button"
				class="lb-pill local__start"
				:disabled="busy"
				@click="look">
				{{ t('cloudink', 'Remove Cloudink data from this browser') }}
			</button>
		</p>

		<div
			v-if="found"
			ref="ask"
			class="local__ask"
			role="group"
			tabindex="-1"
			aria-labelledby="cloudink-local-question">
			<div id="cloudink-local-question">
				<p v-if="!unsaved" class="local__clean">
					{{ t('cloudink', 'Nothing here is waiting for the server.') }}
				</p>
				<template v-else>
					<p><strong>{{ t('cloudink', 'This is not saved on the server yet and will be lost for good:') }}</strong></p>
					<ul>
						<li v-if="found.days.length">
							{{ t('cloudink', 'Unsaved changes of: {days}', { days: dayList }, { escape: false }) }}
						</li>
						<li v-if="found.voiceNotes">
							{{ n('cloudink', '%n voice note that is not uploaded', '%n voice notes that are not uploaded', found.voiceNotes) }}
						</li>
					</ul>
				</template>
			</div>
			<template v-if="unsure">
				<p id="cloudink-local-tabs" class="local__unsure">
					{{ t('cloudink', 'This browser cannot tell whether Cloudink is open in another tab. Such a tab would keep its data here and could store it again. Close all other Cloudink tabs and windows first.') }}
				</p>
				<p>
					<label class="local__closed">
						<input v-model="closed" type="checkbox" aria-describedby="cloudink-local-tabs">
						{{ t('cloudink', 'I have closed all other Cloudink tabs and windows') }}
					</label>
				</p>
			</template>
			<div class="local__actions">
				<button
					type="button"
					class="lb-pill local__remove"
					:disabled="busy || (unsure && !closed)"
					@click="remove">
					{{ unsaved ? t('cloudink', 'Remove and lose it') : t('cloudink', 'Remove') }}
				</button>
				<button type="button" class="lb-pill local__cancel" @click="cancel">
					{{ t('cloudink', 'Cancel') }}
				</button>
			</div>
		</div>

		<p class="local__status" role="status">
			{{ status }}
		</p>
		<p class="local__hint">
			{{ t('cloudink', 'Only your own data is removed, not that of other accounts using this browser.') }}
		</p>
	</div>
</template>

<script>
import { getCurrentUser } from '@nextcloud/auth'
import { t } from '@nextcloud/l10n'
import { useRecordingsStore } from '../stores/recordings.js'
import { formatDate } from '../utils/dates.js'
import { localData, otherTabs, removeLocalText } from '../utils/localData.js'

export default {
	name: 'LocalDataCard',

	data() {
		return {
			busy: false,
			found: null,
			status: '',
			// The browser cannot say which tabs are open: the user has to
			unsure: false,
			closed: false,
		}
	},

	computed: {
		unsaved() {
			return Boolean(this.found && (this.found.days.length || this.found.voiceNotes))
		},

		dayList() {
			return this.found.days.map((day) => formatDate(day)).join(', ')
		},
	},

	methods: {
		// An open tab writes what it holds back into the browser
		async blocked() {
			const others = await otherTabs()
			this.unsure = others === null
			if (others) {
				this.found = null
				this.status = t('cloudink', 'Cloudink is open in another tab, which would keep its data here. Close the other tabs first.')
				return true
			}
			return false
		},

		// Says first what would be lost
		async look() {
			this.busy = true
			this.status = ''
			this.closed = false
			try {
				if (await this.blocked()) {
					return
				}
				const { days } = await localData(getCurrentUser().uid)
				const recordings = useRecordingsStore()
				await recordings.load()
				this.found = { days, voiceNotes: recordings.items.filter((item) => !item.discarded).length }
				await this.$nextTick()
				this.$refs.ask?.focus()
			} catch (e) {
				console.error('Cloudink: could not read the local data', e)
				this.status = t('cloudink', 'This browser does not let Cloudink read what it keeps. Clear the data of this site in the browser\'s settings.')
			} finally {
				this.busy = false
			}
		},

		cancel() {
			this.found = null
			this.$nextTick(() => this.$refs.start?.focus())
		},

		async remove() {
			this.busy = true
			const uid = getCurrentUser().uid
			try {
				if (await this.blocked() || (this.unsure && !this.closed)) {
					return
				}
				const recordings = useRecordingsStore()
				for (const { id } of [...recordings.items]) {
					await recordings.discard(id)
				}
				removeLocalText(uid)
				const noted = !await recordings.clearNotes()
				this.found = null
				// Looked up again: only what is gone is called removed
				const left = await localData(uid)
				// Also one without its audio still says when it was made
				this.status = noted || left.days.length || left.recordings.length || left.preferences.length
					? t('cloudink', 'Not everything could be removed. Clear the data of this site in the browser\'s settings.')
					: t('cloudink', 'Cloudink\'s data was removed from this browser.')
			} catch (e) {
				console.error('Cloudink: could not remove the local data', e)
				this.status = t('cloudink', 'Not everything could be removed. Clear the data of this site in the browser\'s settings.')
			} finally {
				this.busy = false
				this.$nextTick(() => this.$refs.start?.focus())
			}
		},
	},
}
</script>

<style scoped lang="scss">
.local__ask {
	margin: 8px 0;
	padding: 10px 14px;
	border-radius: 12px;
	background: var(--j-surface-soft);
}

.local__actions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.local__closed {
	display: flex;
	align-items: center;
	gap: 8px;

	input {
		min-height: auto;
		margin: 0;
	}
}

.local__status {
	min-height: 20px;
	margin: 4px 0;
}

.local__hint {
	font-size: 13px;
	color: var(--j-text-soft);
}
</style>
