<template>
	<div>
		<p class="settings__hint">
			{{ t('cloudink', 'Import a ZIP file from the Cloudink export. Nothing is overwritten or deleted.') }}
		</p>
		<div class="settings__row">
			<label for="cloudink-import">{{ t('cloudink', 'ZIP file') }}</label>
			<input
				id="cloudink-import"
				ref="input"
				class="file"
				type="file"
				accept=".zip,application/zip"
				:disabled="busy"
				@change="choose">
		</div>

		<template v-if="importable">
			<p v-if="preview.days" class="settings__hint">
				{{ found }}
			</p>
			<p v-if="newLists" class="settings__hint">
				{{ newLists }}
			</p>
			<fieldset v-if="preview.existing" class="choice">
				<legend>{{ existingText }}</legend>
				<label>
					<input v-model="mode" type="radio" value="skip">
					{{ t('cloudink', 'Leave them as they are') }}
				</label>
				<label>
					<input v-model="mode" type="radio" value="append">
					{{ t('cloudink', 'Add the imported text below; mood and place stay as they are') }}
				</label>
			</fieldset>
			<div class="settings__row">
				<button
					type="button"
					class="lb-pill"
					:disabled="busy"
					@click="run">
					{{ t('cloudink', 'Import') }}
				</button>
			</div>
		</template>

		<p class="settings__hint" role="status">
			{{ message }}
		</p>
		<p v-if="problems.length" class="settings__hint">
			{{ t('cloudink', 'Could not be read or stored: {names}', { names: problems.join(', ') }, { escape: false }) }}
		</p>
	</div>
</template>

<script>
import { n, t } from '@nextcloud/l10n'
import { importZip } from '../../api.js'
import { useSettingsStore } from '../../stores/settings.js'
import { useSummaryStore } from '../../stores/summary.js'
import { formatDate } from '../../utils/dates.js'

/** @param {{activities: number, templates: number, dailyQuestions: number}} counts new items */
function listParts({ activities, templates, dailyQuestions }) {
	return [
		activities ? n('cloudink', '%n activity', '%n activities', activities) : '',
		templates ? n('cloudink', '%n writing prompt', '%n writing prompts', templates) : '',
		dailyQuestions ? n('cloudink', '%n question of the day', '%n questions of the day', dailyQuestions) : '',
	].filter(Boolean)
}

export default {
	name: 'ImportCard',

	data() {
		return {
			file: null,
			preview: null,
			mode: 'skip',
			busy: false,
			message: '',
			problems: [],
		}
	},

	computed: {
		// An export without days can still bring activities and prompts
		importable() {
			const p = this.preview
			return Boolean(p && (p.days || p.activities || p.templates || p.completedTemplates || p.dailyQuestions))
		},

		newLists() {
			const parts = listParts(this.preview)
			// Built-in templates are there already, only their texts are new
			const texts = this.preview.completedTemplates
			if (texts) {
				parts.push(n('cloudink', 'texts for %n built-in template', 'texts for %n built-in templates', texts))
			}
			return parts.length
				? t('cloudink', 'New for you: {items}', { items: parts.join(', ') }, { escape: false })
				: ''
		},

		found() {
			const date = (iso) => formatDate(iso, { day: 'numeric', month: 'long', year: 'numeric' })
			const range = `${date(this.preview.from)} – ${date(this.preview.to)}`
			return `${n('cloudink', '%n day found', '%n days found', this.preview.days)}: ${range}`
		},

		existingText() {
			return n('cloudink', '%n of them already has an entry.', '%n of them already have an entry.', this.preview.existing)
		},
	},

	methods: {
		async choose(event) {
			this.file = event.target.files[0] ?? null
			this.preview = null
			this.mode = 'skip'
			this.problems = []
			this.message = ''
			if (!this.file) {
				return
			}
			await this.send('preview', (preview) => {
				this.preview = preview
				this.problems = preview.invalid
				this.message = this.importable ? '' : t('cloudink', 'There is nothing in this file that you do not have already.')
			})
		},

		async run() {
			await this.send(this.mode, (result) => {
				const parts = []
				const lists = listParts(result)
				const completed = result.completedTemplates
					? [n('cloudink', '%n template completed', '%n templates completed', result.completedTemplates)]
					: []
				if (result.added || !(lists.length || completed.length)) {
					parts.push(n('cloudink', '%n day imported', '%n days imported', result.added))
				}
				if (result.appended) {
					parts.push(n('cloudink', '%n day updated', '%n days updated', result.appended))
				}
				if (result.skipped) {
					parts.push(n('cloudink', '%n day left as it was', '%n days left as they were', result.skipped))
				}
				// With no days in front, the bare numbers would say nothing
				const added = parts.length || !lists.length
					? lists
					: [t('cloudink', 'Added: {items}', { items: lists.join(', ') }, { escape: false })]
				this.message = [...parts, ...added, ...completed].join(', ')
				this.problems = result.failed
				this.preview = null
				this.$refs.input.value = ''
				useSummaryStore().refresh()
			})
		},

		async send(mode, done) {
			this.busy = true
			this.message = mode === 'preview' ? t('cloudink', 'Reading the file …') : t('cloudink', 'Importing …')
			const file = this.file
			const request = () => importZip(file, mode)
			try {
				// An import may bring activities and writing prompts along, so it
				// takes its turn among the changes of the settings
				await done(await (mode === 'preview' ? request() : useSettingsStore().runOnServer(request)))
			} catch (e) {
				console.error('Cloudink: import failed', e)
				this.message = t('cloudink', 'The file could not be imported. Is it a ZIP from the export, at most 20 MB?')
			}
			this.busy = false
		},
	},
}
</script>

<style scoped lang="scss">
// Nextcloud gives inputs a frame and width of their own, too wide for a phone
.file {
	max-width: 100%;
	min-width: 0;
	margin: 0;
	border: 0;
	padding-inline: 0;
}

.choice {
	display: flex;
	flex-direction: column;
	gap: 6px;
	margin: 0 0 12px;
	padding: 0;
	border: 0;

	legend {
		margin-bottom: 6px;
	}

	label {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	input {
		flex: none;
		width: 16px;
		height: 16px;
		min-height: 0;
		margin: 0;
	}
}
</style>
