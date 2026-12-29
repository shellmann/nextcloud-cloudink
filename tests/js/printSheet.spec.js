import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import PrintSheet from '../../src/components/PrintSheet.vue'
import { useSettingsStore } from '../../src/stores/settings.js'

vi.mock('../../src/api.js', () => ({ saveSettings: vi.fn() }))
vi.mock('@nextcloud/vue/components/NcRichText', () => ({ default: { props: ['text'], template: '<div>{{ text }}</div>' } }))

describe('the printed journal', () => {
	it('has activities, place and weather of a day', () => {
		setActivePinia(createPinia())
		useSettingsStore().activities = [{ id: 'a-1', name: 'Gardening' }]
		const wrapper = mount(PrintSheet, {
			props: {
				entries: [{
					date: '2026-12-21',
					content: 'Text',
					activities: ['a-1', 'sport'],
					place: { lat: 50, lon: 10, name: 'Smallby' },
					weather: { code: 0, max: 5, min: 1 },
				}],
			},
			global: { stubs: { teleport: true } },
		})
		const lines = wrapper.findAll('.cloudink-print__details').map((line) => line.text())
		expect(lines).toEqual(['Activities: Gardening, Sport', 'Place: Smallby', 'Weather: Clear, 1 / 5 °C'])
		wrapper.unmount()
	})
})
