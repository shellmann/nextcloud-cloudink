import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchPlaceName, fetchPlacePosition, fetchPlaces } from '../../src/api.js'
import DayPlace from '../../src/components/DayPlace.vue'
import { useSettingsStore } from '../../src/stores/settings.js'

vi.mock('../../src/api.js', () => ({
	fetchPlaceName: vi.fn(),
	fetchPlacePosition: vi.fn(),
	fetchPlaces: vi.fn(),
}))

const HERE = { lat: 50, lon: 10 }
const FAR = { lat: 50.12, lon: 10.02 }

/** The component with a parent that hands every change back, as the day view does */
function make(place, { map = true } = {}) {
	setActivePinia(createPinia())
	useSettingsStore().map = map
	const wrapper = mount(DayPlace, {
		props: {
			modelValue: place,
			'onUpdate:modelValue': (value) => wrapper.setProps({ modelValue: value }),
		},
		global: { mocks: { t: (app, text) => text } },
	})
	return wrapper
}

const place = (wrapper) => wrapper.props('modelValue')

async function type(wrapper, name) {
	wrapper.vm.open()
	await wrapper.vm.$nextTick()
	await wrapper.find('input').setValue(name)
	await flushPromises()
}

async function pick(wrapper, position) {
	wrapper.vm.pick(position)
	await flushPromises()
}

beforeEach(() => {
	vi.mocked(fetchPlaceName).mockReset().mockResolvedValue('Looked up')
	vi.mocked(fetchPlacePosition).mockReset().mockResolvedValue(null)
	vi.mocked(fetchPlaces).mockReset().mockResolvedValue([])
})

describe('a new position', () => {
	it('brings its own name, also after a typed one', async () => {
		const wrapper = make({ ...HERE, name: 'Typed', auto: false })
		await pick(wrapper, FAR)
		expect(place(wrapper)).toEqual({ ...FAR, name: 'Looked up', auto: true })
	})

	it('keeps a typed name for the same spot', async () => {
		const wrapper = make({ ...HERE, name: 'Typed', auto: false })
		await pick(wrapper, HERE)
		expect(place(wrapper)).toEqual({ ...HERE, name: 'Typed', auto: false })
		expect(fetchPlaceName).not.toHaveBeenCalled()
	})

	it('is the first one of a typed name', async () => {
		const wrapper = make({ name: 'Grandma\'s garden', auto: false })
		await pick(wrapper, FAR)
		expect(place(wrapper)).toEqual({ ...FAR, name: 'Grandma\'s garden', auto: false })
	})
})

describe('a typed name', () => {
	it('of a town gives a place without position one', async () => {
		vi.mocked(fetchPlaces).mockResolvedValue([{ date: '2026-12-01', ...HERE }])
		vi.mocked(fetchPlacePosition).mockResolvedValue(FAR)
		const wrapper = make(null)
		await type(wrapper, 'Smallby')
		expect(fetchPlacePosition).toHaveBeenCalledWith('Smallby', { date: '2026-12-01', ...HERE })
		expect(place(wrapper)).toEqual({ ...FAR, name: 'Smallby', auto: false })
	})

	it('of another town moves the pin there', async () => {
		vi.mocked(fetchPlacePosition).mockResolvedValue(FAR)
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		await type(wrapper, 'Smallby')
		expect(place(wrapper)).toEqual({ ...FAR, name: 'Smallby', auto: false })
	})

	it('leaves a position in the same area as it is', async () => {
		vi.mocked(fetchPlacePosition).mockResolvedValue({ lat: HERE.lat + 0.01, lon: HERE.lon })
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		await type(wrapper, 'Greatby')
		expect(place(wrapper)).toEqual({ ...HERE, name: 'Greatby', auto: false })
	})

	it('that is no town leaves the position', async () => {
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		await type(wrapper, 'Grandma\'s garden')
		expect(place(wrapper)).toEqual({ ...HERE, name: 'Grandma\'s garden', auto: false })
	})

	it('is not asked for without the map', async () => {
		const wrapper = make(null, { map: false })
		await type(wrapper, 'Smallby')
		expect(fetchPlacePosition).not.toHaveBeenCalled()
		expect(place(wrapper)).toEqual({ name: 'Smallby', auto: false })
	})

	it('is asked for again with Done when it has no position', async () => {
		vi.mocked(fetchPlacePosition).mockResolvedValue(FAR)
		const wrapper = make({ name: 'Smallby', auto: false })
		wrapper.vm.open()
		await wrapper.vm.$nextTick()
		wrapper.vm.done()
		await flushPromises()
		expect(place(wrapper)).toEqual({ ...FAR, name: 'Smallby', auto: false })
	})

	it('stays in the field while something else changes', async () => {
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		wrapper.vm.open()
		await wrapper.vm.$nextTick()
		const input = wrapper.find('input')
		// Typing, not yet confirmed
		input.element.value = 'Smal'
		await input.trigger('input')
		await wrapper.setProps({ weather: { code: 1, max: 3, min: -1 } })
		await wrapper.setProps({ modelValue: { ...HERE, name: 'Newer', auto: true } })
		expect(input.element.value).toBe('Smal')
	})
})
