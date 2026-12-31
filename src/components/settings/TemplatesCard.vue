<template>
	<div>
		<ul class="list">
			<li v-for="template in shown" :key="template.id" class="settings__row">
				<span class="list__title">{{ template.label }}</span>
				<!-- Together, so that a long name sends both to the next line -->
				<span class="list__actions">
					<button
						type="button"
						class="lb-pill"
						:data-edit="template.id"
						:aria-label="t('cloudink', 'Edit {name}', { name: template.label }, { escape: false })"
						@click="edit(template, $event)">
						{{ t('cloudink', 'Edit') }}
					</button>
					<button
						type="button"
						class="lb-pill"
						:aria-label="t('cloudink', 'Remove {name}', { name: template.label }, { escape: false })"
						@click="remove(template)">
						{{ t('cloudink', 'Remove') }}
					</button>
				</span>
			</li>
		</ul>

		<form v-if="draft" class="form" @submit.prevent="save">
			<label for="cloudink-template-title">{{ t('cloudink', 'Title') }}</label>
			<input
				id="cloudink-template-title"
				ref="title"
				v-model="draft.title"
				type="text"
				maxlength="40"
				@input="draft.title = showAsSaved($event)">
			<label for="cloudink-template-questions">{{ t('cloudink', 'Questions, one per line') }}</label>
			<textarea
				id="cloudink-template-questions"
				v-model="draft.questions"
				aria-describedby="cloudink-template-unfit cloudink-template-count"
				:aria-invalid="unfit.length > 0 || lines.length > max"
				rows="5"
				@input="draft.questions = showAsSaved($event)" />
			<QuestionLimits id="cloudink-template-unfit" :lines="unfit" />
			<!-- Why "Save template" cannot be pressed -->
			<p id="cloudink-template-count" class="settings__hint" role="status">
				<template v-if="lines.length > max">
					{{ t('cloudink', 'From 1 to {max} questions. Now: {count}', { max, count: lines.length }) }}
				</template>
			</p>
			<div class="settings__row">
				<button type="submit" class="lb-pill" :disabled="!complete">
					{{ t('cloudink', 'Save template') }}
				</button>
				<button type="button" class="lb-pill" @click="close">
					{{ t('cloudink', 'Cancel') }}
				</button>
				<!-- Only fills the fields: nothing is changed until it is saved -->
				<button
					v-if="original"
					type="button"
					class="lb-pill"
					@click="edit(original)">
					{{ t('cloudink', 'Use the original text') }}
				</button>
			</div>
		</form>
		<div v-else class="settings__row">
			<button
				ref="newButton"
				type="button"
				class="lb-pill"
				@click="edit(null, $event)">
				{{ t('cloudink', 'New template') }}
			</button>
		</div>

		<p class="settings__hint">
			{{ t('cloudink', 'These templates are offered on the Today page. The built-in ones follow the language of Nextcloud until you change them.') }}
		</p>
		<div v-if="removed.length" class="settings__row">
			<span class="settings__hint">{{ t('cloudink', 'Removed:') }}</span>
			<button
				v-for="template in removed"
				:key="template.id"
				type="button"
				class="lb-pill"
				:data-restore="template.id"
				:aria-label="t('cloudink', 'Bring back {name}', { name: template.label }, { escape: false })"
				@click="bringBack(template)">
				{{ template.label }}
			</button>
		</div>
	</div>
</template>

<script>
import QuestionLimits from './QuestionLimits.vue'
import { useSettingsStore } from '../../stores/settings.js'
import { newId } from '../../utils/activities.js'
import { allTemplates, restoredTemplate, showAsSaved, unfitLines, withoutTemplate, withTemplate, writingTemplates } from '../../utils/templates.js'

// As on the server
const MAX = 20

const questionLines = (text) => text.split('\n').map((q) => q.trim()).filter(Boolean)

export default {
	name: 'TemplatesCard',
	components: { QuestionLimits },

	data() {
		return { draft: null, max: MAX }
	},

	computed: {
		store() {
			return useSettingsStore()
		},

		shown() {
			return allTemplates(this.store.templates).filter((t) => !t.hidden)
		},

		removed() {
			return allTemplates(this.store.templates).filter((t) => t.hidden)
		},

		// The built-in template being edited, as it came
		original() {
			return writingTemplates().find((t) => t.id === this.draft?.id)
		},

		lines() {
			return questionLines(this.draft?.questions ?? '')
		},

		unfit() {
			return unfitLines(this.draft?.questions ?? '')
		},

		complete() {
			return Boolean(this.draft?.title.trim()) && this.lines.length > 0 && this.lines.length <= MAX
				&& this.unfit.length === 0
		},
	},

	methods: {
		showAsSaved,

		edit(template, event) {
			// The button to go back to when the form is closed
			if (event) {
				this.opener = event.currentTarget
			}
			this.draft = template
				? { id: template.id, title: template.label, questions: template.questions.join('\n') }
				: { id: null, title: '', questions: '' }
			this.$nextTick(() => this.$refs.title?.focus())
		},

		save() {
			if (!this.complete) {
				return
			}
			// Also added when another tab removed it while it was being edited
			const templates = withTemplate(this.store.templates, {
				id: this.draft.id ?? newId('t'),
				title: this.draft.title.trim(),
				questions: this.lines,
			})
			this.store.update({ templates })
			this.close()
		},

		// The form goes, and the focus must not go with it
		close() {
			this.draft = null
			this.$nextTick(() => {
				// "New template" is drawn anew once the form is gone
				const button = this.opener?.isConnected ? this.opener : this.$refs.newButton
				button?.focus()
			})
		},

		remove(template) {
			const at = this.shown.findIndex((t) => t.id === template.id)
			this.store.update({ templates: withoutTemplate(this.store.templates, template.id) })
			if (template.builtIn) {
				this.focusButton(`[data-restore="${template.id}"]`)
				return
			}
			// An own one is gone: on to its neighbour
			const next = this.shown[at] ?? this.shown[at - 1]
			this.focusButton(next && `[data-edit="${next.id}"]`)
		},

		bringBack(template) {
			this.store.update({ templates: restoredTemplate(this.store.templates, template.id) })
			this.focusButton(`[data-edit="${template.id}"]`)
		},

		// The pressed button goes away, and the focus must not go with it
		focusButton(selector) {
			this.$nextTick(() => {
				const button = selector && this.$el.querySelector(selector)
				// With no template left there is "New template", or the open form
				const other = this.$refs.newButton ?? this.$refs.title
				;(button || other)?.focus()
			})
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

.list__title {
	// A name too long for the line breaks, also one without spaces
	flex: 1 1 auto;
	min-width: 0;
	overflow-wrap: anywhere;
	font-weight: 700;
}

.list__actions {
	display: flex;
	gap: 8px;
	margin-inline-start: auto;
}

.form {
	display: flex;
	flex-direction: column;
	gap: 4px;

	input,
	textarea {
		width: 100%;
		margin: 0 0 6px;
	}
}
</style>
