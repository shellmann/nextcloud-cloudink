import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import QuestionsCard from '../../src/components/settings/QuestionsCard.vue'
import TemplatesCard from '../../src/components/settings/TemplatesCard.vue'

const store = { dailyQuestions: [], templates: [], update: vi.fn() }
vi.mock('../../src/stores/settings.js', () => ({ useSettingsStore: () => store }))

let card
// Without translations: the English text with its placeholders filled in
const t = (app, text, values = {}) => text.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all)
const open = (component) => {
	card = mount(component, { attachTo: document.body, global: { mocks: { t, n: (app, one, many, count, values) => t(app, count === 1 ? one : many, values) } } })
	return card
}
const button = (text) => card.findAll('button').find((b) => b.text() === text || b.attributes('aria-label') === text)

afterEach(() => {
	card.unmount()
	store.update.mockClear()
})

describe('the form of the questions of the day', () => {
	it('gives the focus back when saved or cancelled', async () => {
		open(QuestionsCard)
		for (const leave of ['Save questions', 'Cancel']) {
			await button('Edit questions').trigger('click')
			await card.find('textarea').setValue('Why?')
			await (leave === 'Cancel' ? button(leave).trigger('click') : card.find('form').trigger('submit'))
			expect(document.activeElement).toBe(button('Edit questions').element)
		}
	})

	it('does not save a question that would be altered', async () => {
		open(QuestionsCard)
		await button('Edit questions').trigger('click')
		await card.find('textarea').setValue('Fine?\n' + 'x'.repeat(201))
		await card.find('form').trigger('submit')
		expect(store.update).not.toHaveBeenCalled()
		const hint = card.find('#cloudink-daily-questions-unfit')
		expect(hint.attributes('role')).toBe('status')
		expect(hint.text()).toContain('line 2')
	})
})

describe('the form of a template', () => {
	it('gives the focus back to the button that opened it', async () => {
		open(TemplatesCard)
		for (const opener of ['Edit 5 minutes', 'New template']) {
			await button(opener).trigger('click')
			await button('Cancel').trigger('click')
			expect(document.activeElement).toBe(button(opener).element)
		}
	})
})
