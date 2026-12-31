<template>
	<div>
		<ul class="list">
			<li v-for="template in shown" :key="template.id" class="settings__row">
				<span class="list__title">{{ template.label }}</span>
				<button
					type="button"
					class="lb-pill"
					:aria-label="t('cloudink', 'Edit {name}', { name: template.label }, { escape: false })"
					@click="edit(template)">
					{{ t('cloudink', 'Edit') }}
				</button>
				<button
					type="button"
					class="lb-pill"
					:aria-label="t('cloudink', 'Remove {name}', { name: template.label }, { escape: false })"
					@click="remove(template)">
					{{ t('cloudink', 'Remove') }}
				</button>
			</li>
		</ul>

		<form v-if="draft" class="form" @submit.prevent="save">
			<label for="cloudink-template-title">{{ t('cloudink', 'Title') }}</label>
			<input
				id="cloudink-template-title"
				ref="title"
				v-model="draft.title"
				type="text"
				maxlength="40">
			<label for="cloudink-template-questions">{{ t('cloudink', 'Questions, one per line') }}</label>
			<textarea id="cloudink-template-questions" v-model="draft.questions" rows="5" />
			<div class="settings__row">
				<button type="submit" class="lb-pill" :disabled="!complete">
					{{ t('cloudink', 'Save template') }}
				</button>
				<button type="button" class="lb-pill" @click="draft = null">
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
			<button type="button" class="lb-pill" @click="edit(null)">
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
				:aria-label="t('cloudink', 'Bring back {name}', { name: template.label }, { escape: false })"
				@click="bringBack(template)">
				{{ template.label }}
			</button>
		</div>
	</div>
</template>

<script>
import { useSettingsStore } from '../../stores/settings.js'
import { newId } from '../../utils/activities.js'
import { allTemplates, restoredTemplate, withoutTemplate, withTemplate, writingTemplates } from '../../utils/templates.js'

const questionLines = (text) => text.split('\n').map((q) => q.trim()).filter(Boolean)

export default {
	name: 'TemplatesCard',

	data() {
		return { draft: null }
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

		complete() {
			const lines = questionLines(this.draft?.questions ?? '')
			return Boolean(this.draft?.title.trim()) && lines.length > 0 && lines.length <= 20
		},
	},

	methods: {
		edit(template) {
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
				questions: questionLines(this.draft.questions),
			})
			this.store.update({ templates })
			this.draft = null
		},

		remove(template) {
			this.store.update({ templates: withoutTemplate(this.store.templates, template.id) })
		},

		bringBack(template) {
			this.store.update({ templates: restoredTemplate(this.store.templates, template.id) })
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
	flex: 1;
	font-weight: 700;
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
