<template>
	<p class="settings__hint" role="status">
		<template v-if="lines.length">
			{{ n('cloudink', 'Please change line {lines}: a question has at most {max} characters and no **, it is shown in bold anyway.', 'Please change lines {lines}: a question has at most {max} characters and no **, it is shown in bold anyway.', lines.length, { lines: lines.join(', '), max }) }}
		</template>
	</p>
</template>

<script>
import { MAX_QUESTION_LENGTH } from '../../utils/templates.js'

// The line is always there, so that a screen reader hears the text arrive
export default {
	name: 'QuestionLimits',

	props: {
		// Numbers of the lines that cannot be saved as they are
		lines: {
			type: Array,
			required: true,
		},
	},

	data() {
		return { max: MAX_QUESTION_LENGTH }
	},
}
</script>
