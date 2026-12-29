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

/** As type(), but with Enter, which asks for suggestions */
async function enter(wrapper, name) {
	wrapper.vm.open()
	await wrapper.vm.$nextTick()
	await wrapper.find('input').setValue(name)
	await wrapper.find('input').trigger('keydown.enter')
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
		await enter(wrapper, 'Smallby')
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

	it('can keep the pin with its new name', async () => {
		vi.mocked(searchPlaces).mockResolvedValue(OFFERED)
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		await enter(wrapper, 'Smallby')
		expect(searchPlaces).toHaveBeenCalledWith('Smallby', expect.objectContaining(HERE))
		await wrapper.find('.place__keep-pin').trigger('click')
		expect(place(wrapper)).toEqual({ ...HERE, name: 'Smallby', auto: false })
		expect(suggestions(wrapper)).toHaveLength(0)
	})

	it('is not sent anywhere by leaving the field or with Done', async () => {
		const wrapper = make(null)
		await type(wrapper, 'Smallby')
		wrapper.vm.open()
		await wrapper.vm.$nextTick()
		wrapper.vm.done()
		await flushPromises()
		expect(searchPlaces).not.toHaveBeenCalled()
	})

	it('can stand alone, without the pin of another place', async () => {
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		await type(wrapper, 'Smallby')
		expect(wrapper.find('.place__suggestions legend').text()).toBe('Does the pin still fit?')
		await wrapper.find('.place__keep-name').trigger('click')
		expect(place(wrapper)).toEqual({ name: 'Smallby', auto: false })
		expect(wrapper.find('.place__suggestions').exists()).toBe(false)
		// The answer also ends the editing
		expect(wrapper.find('input').exists()).toBe(false)
	})

	it('loses its offers when the pin is set on the map', async () => {
		vi.mocked(searchPlaces).mockResolvedValue(OFFERED)
		const wrapper = make(null)
		await enter(wrapper, 'Smallby')
		await pick(wrapper, FAR)
		expect(suggestions(wrapper)).toHaveLength(0)
	})

	it('that no place is called leaves the position', async () => {
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		await type(wrapper, 'Grandma\'s garden')
		expect(place(wrapper)).toEqual({ pin: HERE, name: 'Grandma\'s garden', auto: false })
		expect(suggestions(wrapper)).toHaveLength(0)
	})

	it('is not asked for without the map', async () => {
		const wrapper = make(null, { map: false })
		await type(wrapper, 'Smallby')
		expect(searchPlaces).not.toHaveBeenCalled()
		expect(place(wrapper)).toEqual({ name: 'Smallby', auto: false })
	})

	it('is offered places again with Enter when it has no position', async () => {
		vi.mocked(searchPlaces).mockResolvedValue(OFFERED)
		const wrapper = make({ name: 'Smallby', auto: false })
		wrapper.vm.open()
		await wrapper.vm.$nextTick()
		await wrapper.find('input').trigger('keydown.enter')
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
		expect(wrapper.find('.place__hint').text()).toBe('Press Enter or “Search place” to see suggestions.')
	})
})

describe('keyboard and screen reader', () => {
	it('keeps the focus on the place after Enter', async () => {
		const wrapper = make(null)
		document.body.appendChild(wrapper.element)
		wrapper.vm.open()
		await wrapper.vm.$nextTick()
		await wrapper.find('input').setValue('Smallby')
		await wrapper.find('input').trigger('keydown.enter')
		await flushPromises()
		expect(document.activeElement.textContent.trim()).toBe('Change')
		wrapper.element.remove()
	})

	it('says how many places appeared', async () => {
		vi.mocked(searchPlaces).mockResolvedValue(OFFERED)
		const wrapper = make(null)
		const spoken = () => wrapper.find('.hidden-visually[role="status"]').text()
		expect(spoken()).toBe('')
		await enter(wrapper, 'Smallby')
		expect(spoken()).toContain('to choose from below')
	})
})

describe('a place that got another name', () => {
	const RENAMED = { name: 'Smallby', auto: false, pin: HERE }

	it('keeps its pin aside until the user says it fits', async () => {
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		await type(wrapper, 'Smallby')
		expect(place(wrapper)).toEqual(RENAMED)
		await wrapper.find('.place__keep-pin').trigger('click')
		expect(place(wrapper)).toEqual({ ...HERE, name: 'Smallby', auto: false })
		expect(wrapper.find('.place__search').exists()).toBe(false)
	})

	it('asks again when the day is opened anew', () => {
		const wrapper = make(RENAMED)
		expect(wrapper.find('.place__pin legend').text()).toBe('Does the pin still fit?')
	})

	it('has its pin back without the name', async () => {
		const wrapper = make(RENAMED)
		await type(wrapper, '')
		expect(place(wrapper)).toEqual({ ...HERE, auto: false })
	})

	it('names a pin that had no name without asking', async () => {
		// auto: false, so that no name is looked up first
		const wrapper = make({ ...HERE, auto: false })
		await type(wrapper, 'Smallby')
		expect(place(wrapper)).toEqual({ ...HERE, name: 'Smallby', auto: false })
	})

	it('stays answered when suggestions arrive late', async () => {
		let answer
		vi.mocked(searchPlaces).mockReturnValue(new Promise((resolve) => { answer = resolve }))
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		await enter(wrapper, 'Smallby')
		await wrapper.find('.place__keep-pin').trigger('click')
		answer(OFFERED)
		await flushPromises()
		expect(wrapper.find('.place__search').exists()).toBe(false)
	})
})

describe('the place search', () => {
	it('has a button of its own beside the field', async () => {
		vi.mocked(searchPlaces).mockResolvedValue(OFFERED)
		const wrapper = make(null)
		wrapper.vm.open()
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.place__go').element.disabled).toBe(true)
		await wrapper.find('input').setValue('Smallby')
		await wrapper.find('.place__go').trigger('click')
		await flushPromises()
		expect(searchPlaces).toHaveBeenCalledWith('Smallby', null)
		expect(suggestions(wrapper)).toHaveLength(2)
	})

	it('says that it failed instead of finding nothing, and tries again', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {})
		vi.mocked(searchPlaces).mockRejectedValueOnce(new Error('502')).mockResolvedValue(OFFERED)
		const wrapper = make(null)
		await enter(wrapper, 'Smallby')
		expect(wrapper.find('.place__failed').text()).toContain('The place search failed.')
		expect(wrapper.find('.place__status').text()).toBe('')

		await wrapper.find('.place__retry').trigger('click')
		await flushPromises()
		expect(wrapper.find('.place__failed').exists()).toBe(false)
		expect(suggestions(wrapper)).toHaveLength(2)
	})

	it('explains the question about the pin and offers both answers once', async () => {
		vi.mocked(searchPlaces).mockResolvedValue(OFFERED)
		const wrapper = make({ ...HERE, name: 'Looked up', auto: true })
		await enter(wrapper, 'Smallby')
		expect(wrapper.find('.place__pin').text()).toContain('the pin may be somewhere else')
		expect(wrapper.findAll('.place__keep-pin')).toHaveLength(1)
		expect(wrapper.findAll('.place__keep-name')).toHaveLength(1)
		await wrapper.find('.place__keep-name').trigger('click')
		expect(place(wrapper)).toEqual({ name: 'Smallby', auto: false })
	})
})
