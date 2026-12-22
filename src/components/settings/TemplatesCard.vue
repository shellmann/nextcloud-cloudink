<template>
	<div>
		<ul class="list">
			<li v-for="template in store.templates" :key="template.id" class="settings__row">
				<span class="list__title">{{ template.title }}</span>
				<button
					type="button"
					class="lb-pill"
					:aria-label="t('cloudink', 'Edit {name}', { name: template.title }, { escape: false })"
					@click="edit(template)">
					{{ t('cloudink', 'Edit') }}
				</button>
				<button
					type="button"
					class="lb-pill"
					:aria-label="t('cloudink', 'Remove {name}', { name: template.title }, { escape: false })"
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
			</div>
		</form>
		<div v-else class="settings__row">
			<button type="button" class="lb-pill" @click="edit(null)">
				{{ t('cloudink', 'New template') }}
			</button>
		</div>

		<p class="settings__hint">
			{{ t('cloudink', 'Your own writing prompts appear on the Today page next to the built-in ones.') }}
		</p>
	</div>
</template>

<script>
import { useSettingsStore } from '../../stores/settings.js'
import { newId } from '../../utils/activities.js'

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

		complete() {
			const lines = questionLines(this.draft?.questions ?? '')
			return Boolean(this.draft?.title.trim()) && lines.length > 0 && lines.length <= 20
		},
	},

	methods: {
		edit(template) {
			this.draft = template
				? { id: template.id, title: template.title, questions: template.questions.join('\n') }
				: { id: null, title: '', questions: '' }
			this.$nextTick(() => this.$refs.title?.focus())
		},

		save() {
			if (!this.complete) {
				return
			}
			const template = {
				id: this.draft.id ?? newId('t'),
				title: this.draft.title.trim(),
				questions: questionLines(this.draft.questions),
			}
			// Also added when another tab removed it while it was being edited
			const templates = this.store.templates.some((t) => t.id === template.id)
				? this.store.templates.map((t) => (t.id === template.id ? template : t))
				: [...this.store.templates, template]
			this.store.update({ templates })
			this.draft = null
		},

		remove(template) {
			this.store.update({ templates: this.store.templates.filter((t) => t.id !== template.id) })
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
