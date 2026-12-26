import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchPlaceName, fetchPlaces, searchPlaces } from '../../src/api.js'
import DayPlace from '../../src/components/DayPlace.vue'
import { useSettingsStore } from '../../src/stores/settings.js'

vi.mock('../../src/api.js', () => ({
	fetchPlaceName: vi.fn(),
	fetchPlaces: vi.fn(),
	searchPlaces: vi.fn(),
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
	await wrapper.find('input').trigger('blur')
	await flushPromises()
}

async function pick(wrapper, position) {
	wrapper.vm.pick(position)
	await flushPromises()
}

beforeEach(() => {
	vi.mocked(fetchPlaceName).mockReset().mockResolvedValue('Looked up')
	vi.mocked(searchPlaces).mockReset().mockResolvedValue([])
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

const OFFERED = [
	{ ...FAR, name: 'Smallby, Greatby', detail: 'State, Land' },
	{ lat: 56.5, lon: -3.5, name: 'Smallby', detail: 'Far County, Farland' },
]

const suggestions = (wrapper) => wrapper.findAll('.place__search .place__suggestion')

describe('a typed name', () => {
	it('offers places and leaves the position until one is chosen', async () => {
		vi.mocked(fetchPlaces).mockResolvedValue([{ date: '2026-12-01', ...HERE }])
		vi.mocked(searchPlaces).mockResolvedValue(OFFERED)
		const wrapper = make(null)
		await type(wrapper, 'Smallby')
		expect(searchPlaces).toHaveBeenCalledWith('Smallby', { date: '2026-12-01', ...HERE })
		expect(suggestions(wrapper).map((item) => item.findAll('span').map((part) => part.text()))).toEqual([
			['📍 Smallby, Greatby', 'State, Land'],
			['📍 Smallby', 'Far County, Farland'],
		])
		expect(place(wrapper)).toEqual({ name: 'Smallby', auto: false })

		await suggestions(wrapper)[0].trigger('click')
		expect(place(wrapper)).toEqual({ ...FAR, name: 'Smallby, Greatby', auto: false })
		expect(suggestions(wrapper)).toHaveLength(0)
	})

	it('can be kept as it is', async () => {
		vi.mocked(searchPlaces).mockResolvedValue(OFFERED)
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		await type(wrapper, 'Smallby')
		expect(searchPlaces).toHaveBeenCalledWith('Smallby', expect.objectContaining(HERE))
		await wrapper.find('.place__suggestions .lb-pill').trigger('click')
		expect(place(wrapper)).toEqual({ ...HERE, name: 'Smallby', auto: false })
		expect(suggestions(wrapper)).toHaveLength(0)
	})

	it('loses its offers when the pin is set on the map', async () => {
		vi.mocked(searchPlaces).mockResolvedValue(OFFERED)
		const wrapper = make(null)
		await type(wrapper, 'Smallby')
		await pick(wrapper, FAR)
		expect(suggestions(wrapper)).toHaveLength(0)
	})

	it('that no place is called leaves the position', async () => {
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		await type(wrapper, 'Grandma\'s garden')
		expect(place(wrapper)).toEqual({ ...HERE, name: 'Grandma\'s garden', auto: false })
		expect(suggestions(wrapper)).toHaveLength(0)
	})

	it('is not asked for without the map', async () => {
		const wrapper = make(null, { map: false })
		await type(wrapper, 'Smallby')
		expect(searchPlaces).not.toHaveBeenCalled()
		expect(place(wrapper)).toEqual({ name: 'Smallby', auto: false })
	})

	it('is offered places again with Done when it has no position', async () => {
		vi.mocked(searchPlaces).mockResolvedValue(OFFERED)
		const wrapper = make({ name: 'Smallby', auto: false })
		wrapper.vm.open()
		await wrapper.vm.$nextTick()
		wrapper.vm.done()
		await flushPromises()
		expect(suggestions(wrapper)).toHaveLength(2)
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

const KNOWN = [
	{ date: '2026-12-01', ...HERE, name: 'Smallby' },
	{ date: '2026-12-09', ...HERE, name: 'Smallby' },
	{ date: '2026-12-05', ...FAR, name: 'Old Smallby' },
	{ date: '2026-12-07', ...FAR, name: 'Greatby' },
]

const own = (wrapper) => wrapper.findAll('.place__own .place__suggestion')

/** Type without leaving the field */
async function begin(wrapper, text) {
	wrapper.vm.open()
	await flushPromises()
	await wrapper.find('input').setValue(text)
}

describe('own places', () => {
	beforeEach(() => vi.mocked(fetchPlaces).mockResolvedValue(KNOWN))

	it('are offered while typing, once each, without asking anyone', async () => {
		const wrapper = make(null)
		await begin(wrapper, 'small')
		expect(own(wrapper).map((item) => item.text())).toEqual(['📍 Smallby', '📍 Old Smallby'])
		expect(searchPlaces).not.toHaveBeenCalled()
	})

	it('are one with and without the name of the town', async () => {
		vi.mocked(fetchPlaces).mockResolvedValue([
			{ date: '2026-12-01', ...HERE, name: 'Smallby' },
			{ date: '2026-12-09', ...HERE, name: 'Smallby, Greatby' },
		])
		const wrapper = make(null)
		await begin(wrapper, 'small')
		expect(own(wrapper).map((item) => item.text())).toEqual(['📍 Smallby, Greatby'])
	})

	it('set name and position when chosen', async () => {
		const wrapper = make(null)
		await begin(wrapper, 'gre')
		await own(wrapper)[0].trigger('click')
		await flushPromises()
		expect(place(wrapper)).toEqual({ ...FAR, name: 'Greatby', auto: false })
		expect(searchPlaces).not.toHaveBeenCalled()
		expect(fetchPlaceName).not.toHaveBeenCalled()
	})

	it('can be reached without the half typed name being taken', async () => {
		const wrapper = make(null)
		await begin(wrapper, 'gre')
		await wrapper.find('input').trigger('blur', { relatedTarget: own(wrapper)[0].element })
		await flushPromises()
		expect(place(wrapper)).toBeNull()
		expect(searchPlaces).not.toHaveBeenCalled()
		expect(own(wrapper)).toHaveLength(1)
	})

	it('are not listed for the name the day already has', async () => {
		const wrapper = make({ ...HERE, name: 'Smallby', auto: false })
		wrapper.vm.open()
		await flushPromises()
		expect(own(wrapper)).toHaveLength(0)
	})

	it('are offered without the map too, but Enter is not mentioned then', async () => {
		const wrapper = make(null, { map: false })
		await begin(wrapper, 'gre')
		expect(own(wrapper)).toHaveLength(1)
		expect(wrapper.find('.place__hint').exists()).toBe(false)
	})

	it('come with the hint what Enter does', async () => {
		const wrapper = make(null)
		await begin(wrapper, 'xy')
		expect(own(wrapper)).toHaveLength(0)
		expect(wrapper.find('.place__hint').text()).toBe('Press Enter to see suggestions.')
	})
})
