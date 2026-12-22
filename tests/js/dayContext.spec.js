import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchDay, fetchWatched } from '../../src/api.js'
import DayContext from '../../src/components/DayContext.vue'
import { useSettingsStore } from '../../src/stores/settings.js'

vi.mock('../../src/api.js', () => ({ fetchDay: vi.fn(), fetchWatched: vi.fn() }))
vi.mock('../../src/utils/photos.js', () => ({ takenPhotos: async () => ({ photos: [], more: 0 }) }))

const text = (app, message, values = {}) => message.replace('{title}', values.title)
vi.mock('@nextcloud/l10n', () => ({ t: (...args) => text(...args), getLanguage: () => 'en', getCanonicalLocale: () => 'en' }))

const open = () => mount(DayContext, {
	props: { date: '2026-12-21', content: '' },
	global: { mocks: { t: text } },
})

describe('also on this day', () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		vi.mocked(fetchDay).mockResolvedValue({ events: [] })
		vi.mocked(fetchWatched).mockReset().mockResolvedValue([
			{ type: 'series', id: 3, libraryId: 2, title: 'Dark', rating: null, episodes: [{ season: 1, episode: 2 }] },
		])
		vi.spyOn(console, 'error').mockImplementation(() => {})
	})

	it('asks MovieDB once the settings say it is there', async () => {
		const wrapper = open()
		await flushPromises()
		expect(fetchWatched).not.toHaveBeenCalled()

		useSettingsStore().movieDbAvailable = true
		await flushPromises()
		expect(fetchWatched).toHaveBeenCalledWith('2026-12-21')
		expect(wrapper.text()).toContain('Dark (S1E2)')
		expect(wrapper.find('a').attributes('href')).toMatch(/moviedb\/#\/tv\/3\?library=2$/)
	})

	it('says when MovieDB cannot answer', async () => {
		useSettingsStore().movieDbAvailable = true
		vi.mocked(fetchWatched).mockRejectedValue({ response: { status: 404 } })
		const wrapper = open()
		await flushPromises()
		expect(wrapper.find('li').exists()).toBe(false)
		expect(wrapper.find('[role="status"]').text()).toContain('MovieDB 1.16')

		vi.mocked(fetchWatched).mockRejectedValue({ response: { status: 500 } })
		await wrapper.setProps({ date: '2026-12-20' })
		await flushPromises()
		expect(wrapper.find('[role="status"]').text()).toContain('could not be loaded')
	})
})
