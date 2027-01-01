<template>
	<div>
		<p class="settings__hint">
			{{ t('cloudink', 'One of these questions is offered above the page of a day, another one the next day.') }}
		</p>

		<form v-if="draft !== null" class="form" @submit.prevent="save">
			<label for="cloudink-daily-questions">{{ t('cloudink', 'Questions, one per line') }}</label>
			<textarea
				id="cloudink-daily-questions"
				ref="questions"
				v-model="draft"
				aria-describedby="cloudink-daily-questions-count cloudink-daily-questions-unfit"
				:aria-invalid="unfit.length > 0"
				rows="12"
				@input="draft = showAsSaved($event)" />
			<p id="cloudink-daily-questions-count" class="settings__hint">
				{{ t('cloudink', 'From 1 to {max} questions. Now: {count}', { max, count: lines.length }) }}
			</p>
			<QuestionLimits id="cloudink-daily-questions-unfit" :lines="unfit" />
			<div class="settings__row">
				<button type="submit" class="lb-pill" :disabled="!complete">
					{{ t('cloudink', 'Save questions') }}
				</button>
				<button type="button" class="lb-pill" @click="close">
					{{ t('cloudink', 'Cancel') }}
				</button>
				<!-- Only fills the field: nothing is changed until it is saved -->
				<button type="button" class="lb-pill" @click="draft = original.join('\n')">
					{{ t('cloudink', 'Use the original questions') }}
				</button>
			</div>
		</form>
		<div v-else class="settings__row">
			<button
				ref="editButton"
				type="button"
				class="lb-pill"
				@click="edit">
				{{ t('cloudink', 'Edit questions') }}
			</button>
		</div>

		<p class="settings__hint">
			{{ store.dailyQuestions.length
				? t('cloudink', 'You use your own questions. They stay as you wrote them, and new questions of later versions of Cloudink are not added.')
				: t('cloudink', 'You use the questions of Cloudink. They follow the language of Nextcloud.') }}
		</p>
	</div>
</template>

<script>
import QuestionLimits from './QuestionLimits.vue'
import { useSettingsStore } from '../../stores/settings.js'
import { questions } from '../../utils/questions.js'
import { showAsSaved, unfitLines } from '../../utils/templates.js'

// As on the server
const MAX = 100

export default {
	name: 'QuestionsCard',
	components: { QuestionLimits },

	data() {
		return { draft: null, max: MAX }
	},

	computed: {
		store() {
			return useSettingsStore()
		},

		original() {
			return questions()
		},

		lines() {
			return (this.draft ?? '').split('\n').map((q) => q.trim()).filter(Boolean)
		},

		unfit() {
			return unfitLines(this.draft ?? '')
		},

		complete() {
			return this.lines.length > 0 && this.lines.length <= MAX && this.unfit.length === 0
		},
	},

	methods: {
		showAsSaved,

		edit() {
			const own = this.store.dailyQuestions
			this.draft = (own.length ? own : this.original).join('\n')
			this.$nextTick(() => this.$refs.questions?.focus())
		},

		save() {
			if (!this.complete) {
				return
			}
			// Unchanged questions of the app are not kept, so that they stay
			// translated
			const own = this.lines.join('\n') === this.original.join('\n') ? [] : this.lines
			this.store.update({ dailyQuestions: own })
			this.close()
		},

		// The form goes, and the focus must not go with it
		close() {
			this.draft = null
			this.$nextTick(() => this.$refs.editButton?.focus())
		},
	},
}
</script>

<style scoped lang="scss">
.form {
	display: flex;
	flex-direction: column;
	gap: 4px;

	textarea {
		width: 100%;
		margin: 0;
	}
}
</style>
