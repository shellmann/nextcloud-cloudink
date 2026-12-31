import { describe, expect, it } from 'vitest'
import { dailyQuestion, questions } from '../../src/utils/questions.js'
import { allTemplates, mergeTemplates, restoredTemplate, unfitLines, withoutTemplate, withTemplate, writingTemplates } from '../../src/utils/templates.js'

const [five] = writingTemplates()
const asItCame = { id: five.id, title: five.label, questions: five.questions }
const own = { id: 't-1', title: 'Evening', questions: ['And?'] }
const find = (stored, id) => allTemplates(stored).find((t) => t.id === id)

describe('built-in templates', () => {
	it('are offered as they came, before the own ones', () => {
		expect(allTemplates([own]).map((t) => t.id)).toEqual([...writingTemplates().map((t) => t.id), 't-1'])
		expect(find([], five.id)).toMatchObject({ label: five.label, questions: five.questions, builtIn: true, hidden: false })
	})

	it('keep only what was changed, so that the rest stays translated', () => {
		const stored = withTemplate([], { ...asItCame, questions: ['Mine?'] })
		expect(stored).toEqual([{ id: five.id, title: '', questions: ['Mine?'], hidden: false }])
		expect(find(stored, five.id)).toMatchObject({ label: five.label, questions: ['Mine?'] })
	})

	it('are forgotten once they are as they came again', () => {
		const changed = withTemplate([own], { ...asItCame, title: 'Short' })
		expect(withTemplate(changed, asItCame)).toEqual([own])
	})

	it('keep their changes while they are removed', () => {
		const changed = withTemplate([], { ...asItCame, title: 'Short' })
		const removed = withoutTemplate(changed, five.id)
		expect(find(removed, five.id).hidden).toBe(true)
		expect(find(restoredTemplate(removed, five.id), five.id)).toMatchObject({ label: 'Short', hidden: false })
	})

	it('leave nothing behind when removed unchanged and brought back', () => {
		const removed = withoutTemplate([own], five.id)
		expect(restoredTemplate(removed, five.id)).toEqual([own])
	})

	it('leave own templates as before', () => {
		const stored = withTemplate([], own)
		expect(stored).toEqual([own])
		expect(withTemplate(stored, { ...own, title: 'Night' })).toEqual([{ ...own, title: 'Night' }])
		expect(withoutTemplate(stored, own.id)).toEqual([])
	})
})

describe('two changes of one built-in template', () => {
	const change = (title, questions) => ({ id: five.id, title, questions, hidden: false })

	it('keep both fields, also when neither had a change to start from', () => {
		expect(mergeTemplates([], [change('Short', [])], [change('', ['Why?'])])).toEqual([change('Short', ['Why?'])])
	})

	it('keep the other one when one is taken back', () => {
		const before = [change('', ['Why?'])]
		expect(mergeTemplates(before, [change('Short', ['Why?'])], [])).toEqual([change('Short', [])])
	})

	it('leave nothing for a template as it came', () => {
		expect(mergeTemplates([], [], [own])).toEqual([own])
		expect(mergeTemplates([change('Short', [])], [change('Short', [])], [])).toEqual([])
	})
})

describe('questions that the server would alter', () => {
	it('are named by their line', () => {
		const text = ['Fine?', 'x'.repeat(201), '', '**Bold?**', 'x'.repeat(200), '\u{1F600}'.repeat(200)].join('\n')
		expect(unfitLines(text)).toEqual([2, 4])
	})
})

describe('own questions of the day', () => {
	it('are used instead of the app\'s', () => {
		expect(dailyQuestion('2026-12-31', 0, ['Mine?'])).toBe('Mine?')
		expect(dailyQuestion('2026-12-31', 5, ['Mine?'])).toBe('Mine?')
	})

	it('give way to the app\'s when there are none', () => {
		expect(questions()).toContain(dailyQuestion('2026-12-31', 0, []))
	})
})
