import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ImportCard from '../../src/components/settings/ImportCard.vue'

const counts = { activities: 0, templates: 0, completedTemplates: 1, dailyQuestions: 0 }

vi.mock('../../src/api.js', () => ({
	importZip: async (file, mode) => (mode === 'preview'
		? { ...counts, days: 0, existing: 0, invalid: [] }
		: { ...counts, added: 0, appended: 0, skipped: 0, failed: [] }),
}))
vi.mock('../../src/stores/settings.js', () => ({ useSettingsStore: () => ({ runOnServer: (request) => request() }) }))
vi.mock('../../src/stores/summary.js', () => ({ useSummaryStore: () => ({ refresh: () => {} }) }))
vi.mock('@nextcloud/l10n', () => {
	const t = (app, text, values = {}) => text.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all)
	const n = (app, one, many, count) => (count === 1 ? one : many).replace('%n', count)
	return { t, n, translate: t, translatePlural: n }
})

describe('an import that only completes a built-in template', () => {
	it('does not call it a new one', async () => {
		const { t, n } = await import('@nextcloud/l10n')
		const card = mount(ImportCard, { global: { mocks: { t, n } } })
		const input = card.find('input[type="file"]')
		Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'x.zip')] })

		await input.trigger('change')
		await flushPromises()
		expect(card.text()).toContain('New for you: texts for 1 built-in template')

		await card.findAll('button').find((b) => b.text() === 'Import').trigger('click')
		await flushPromises()
		expect(card.text()).toContain('1 template completed')
		expect(card.text()).not.toContain('Added:')
		card.unmount()
	})
})
