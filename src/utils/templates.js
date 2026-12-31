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
 * The settings keep the user's own templates and, under the id of a built-in
 * one, what was changed about it: an empty title or no questions stand for the
 * app's own texts, which then follow the language.
 *
 * @param {object[]} stored templates of the settings
 * @return {Array<{id: string, label: string, questions: string[], builtIn: boolean, hidden: boolean}>}
 * the built-in ones first, removed ones included
 */
export function allTemplates(stored) {
	const changes = new Map(stored.map((template) => [template.id, template]))
	const builtIn = writingTemplates().map((template) => {
		const change = changes.get(template.id)
		return {
			id: template.id,
			label: change?.title || template.label,
			questions: change?.questions.length ? change.questions : template.questions,
			builtIn: true,
			hidden: Boolean(change?.hidden),
		}
	})
	const ids = new Set(builtIn.map((template) => template.id))
	const own = ownTemplates(stored.filter((template) => !ids.has(template.id)))
	return [...builtIn, ...own.map((template) => ({ ...template, builtIn: false, hidden: false }))]
}

const builtInTemplate = (id) => writingTemplates().find((template) => template.id === id)

const sameLines = (a, b) => a.length === b.length && a.every((line, i) => line === b[i])

/**
 * @param {object[]} stored templates of the settings
 * @param {string} id of one of them, or of a new one
 * @param {object|null} template to put where it was, or at the end; null takes it out
 * @return {object[]} the templates afterwards
 */
function replaced(stored, id, template) {
	if (!template) {
		return stored.filter((t) => t.id !== id)
	}
	return stored.some((t) => t.id === id)
		? stored.map((t) => (t.id === id ? template : t))
		: [...stored, template]
}

// Nothing to keep for a built-in one that is as it came and in use
const asStored = (change) => (change.title || change.questions.length || change.hidden ? change : null)

/**
 * @param {object[]} stored templates of the settings
 * @param {{id: string, title: string, questions: string[]}} template as edited
 * @return {object[]} the templates with it
 */
export function withTemplate(stored, { id, title, questions }) {
	const original = builtInTemplate(id)
	if (!original) {
		return replaced(stored, id, { id, title, questions })
	}
	return replaced(stored, id, asStored({
		id,
		title: title === original.label ? '' : title,
		questions: sameLines(questions, original.questions) ? [] : questions,
		hidden: false,
	}))
}

/**
 * An own template is gone, a built-in one is hidden and keeps its changes.
 *
 * @param {object[]} stored templates of the settings
 * @param {string} id of the template
 * @return {object[]} the templates without it
 */
export function withoutTemplate(stored, id) {
	if (!builtInTemplate(id)) {
		return replaced(stored, id, null)
	}
	const change = stored.find((t) => t.id === id) ?? { id, title: '', questions: [] }
	return replaced(stored, id, { ...change, hidden: true })
}

/**
 * @param {object[]} stored templates of the settings
 * @param {string} id of a removed built-in template
 * @return {object[]} the templates with it in use again
 */
export function restoredTemplate(stored, id) {
	const change = stored.find((t) => t.id === id)
	return change ? replaced(stored, id, asStored({ ...change, hidden: false })) : stored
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
