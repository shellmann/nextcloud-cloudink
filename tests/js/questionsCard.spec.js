import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import QuestionsCard from '../../src/components/settings/QuestionsCard.vue'
import TemplatesCard from '../../src/components/settings/TemplatesCard.vue'
import { useSettingsStore } from '../../src/stores/settings.js'

vi.mock('../../src/stores/settings.js', async () => {
	const { reactive } = await import('vue')
	const store = reactive({ dailyQuestions: [], templates: [] })
	store.update = vi.fn((change) => Object.assign(store, change))
	return { useSettingsStore: () => store }
})

const store = useSettingsStore()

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
	store.dailyQuestions = []
	store.templates = []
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

describe('tabs', () => {
	it('show as the spaces they are saved as', async () => {
		open(QuestionsCard)
		await button('Edit questions').trigger('click')
		await card.find('textarea').setValue('Why\tnot?\nHow?')
		expect(card.find('textarea').element.value).toBe('Why not?\nHow?')
		await card.find('form').trigger('submit')
		expect(store.dailyQuestions).toEqual(['Why not?', 'How?'])
	})

	it('also in a template and its title', async () => {
		open(TemplatesCard)
		await button('New template').trigger('click')
		await card.find('input').setValue('My\tevening')
		await card.find('textarea').setValue('And\tthen?')
		await card.find('form').trigger('submit')
		expect(store.templates).toMatchObject([{ title: 'My evening', questions: ['And then?'] }])
	})
})

describe('removing and bringing back a template', () => {
	it('keeps the focus on the card', async () => {
		open(TemplatesCard)
		await button('Remove Gratitude').trigger('click')
		expect(document.activeElement).toBe(button('Bring back Gratitude').element)
		await button('Bring back Gratitude').trigger('click')
		expect(document.activeElement).toBe(button('Edit Gratitude').element)
	})

	it('moves to a neighbour when an own one is gone', async () => {
		store.templates = [{ id: 't-1', title: 'First', questions: ['?'] }, { id: 't-2', title: 'Second', questions: ['?'] }]
		open(TemplatesCard)
		await button('Remove First').trigger('click')
		expect(document.activeElement).toBe(button('Edit Second').element)
		await button('Remove Second').trigger('click')
		expect(document.activeElement).toBe(button('Edit Week in review').element)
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

describe('a template with too many questions', () => {
	it('says why it cannot be saved', async () => {
		open(TemplatesCard)
		await button('New template').trigger('click')
		await card.find('#cloudink-template-title').setValue('Long')
		const count = card.find('#cloudink-template-count')
		expect(count.text()).toBe('')

		await card.find('textarea').setValue('Why?\n'.repeat(21))
		expect(count.text()).toContain('Now: 21')
		expect(card.find('textarea').attributes('aria-invalid')).toBe('true')
		expect(button('Save template').attributes('disabled')).toBeDefined()
	})
})
