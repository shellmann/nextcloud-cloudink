import { t } from '@nextcloud/l10n'

/**
 * Writing prompts. A template only adds questions; the answers stay free text.
 *
 * @return {Array<{id: string, label: string, questions: string[]}>}
 */
export function writingTemplates() {
	return [
		{
			id: 'five-minutes',
			label: t('cloudink', '5 minutes'),
			questions: [
				t('cloudink', 'What was good today?'),
				t('cloudink', 'What am I grateful for?'),
				t('cloudink', 'One sentence about today:'),
			],
		},
		{
			id: 'gratitude',
			label: t('cloudink', 'Gratitude'),
			questions: [
				t('cloudink', 'Three things I am grateful for:'),
				t('cloudink', 'Who made my day better?'),
			],
		},
		{
			id: 'week',
			label: t('cloudink', 'Week in review'),
			questions: [
				t('cloudink', 'What did I learn this week?'),
				t('cloudink', 'What would I do differently?'),
				t('cloudink', 'What do I want to focus on next week?'),
			],
		},
	]
}

/**
 * The longer questions of the "one day a year", after Christa Wolf.
 *
 * @return {{id: string, label: string, questions: string[]}}
 */
export function oneDayTemplate() {
	return {
		id: 'one-day',
		label: t('cloudink', 'One day a year'),
		questions: [
			t('cloudink', 'How was the weather this morning?'),
			t('cloudink', 'What am I doing today?'),
			t('cloudink', 'What is on my mind?'),
			t('cloudink', 'What is happening in the world?'),
		],
	}
}

/**
 * Markdown with the template's questions appended: each one in bold, followed by
 * an empty list item for the answer (Markdown drops plain empty lines).
 *
 * @param {string} text current text
 * @param {string[]} questions questions to add
 * @return {string}
 */
export function appendQuestions(text, questions) {
	const block = questions.map((q) => `**${q}**\n\n- \n`).join('\n')
	const trimmed = text.replace(/\s+$/, '')
	return trimmed === '' ? block : `${trimmed}\n\n${block}`
}

/**
 * @param {Array<{id: string, title: string, questions: string[]}>} own templates of the user
 * @return {Array<{id: string, label: string, questions: string[]}>}
 */
export function ownTemplates(own) {
	return own.map(({ id, title, questions }) => ({ id, label: title, questions }))
}

/**
 * A list item with text from elsewhere (event or film title), which must not
 * turn into formatting, links or pictures.
 *
 * @param {string} symbol in front
 * @param {string} text plain text
 * @return {string} markdown
 */
export function markdownLine(symbol, text) {
	return `- ${symbol} ${text.replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>~|]/g, '\\$&')}`
}

/**
 * @param {string} content markdown
 * @param {string} line see markdownLine
 * @return {string} the content with the line at its end
 */
export function appendLine(content, line) {
	const trimmed = content.replace(/\s+$/, '')
	return trimmed === '' ? line : `${trimmed}\n\n${line}`
}
