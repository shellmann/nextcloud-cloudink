// The day view as a whole: what a person does, and what the server and the
// browser then hold
import { showWarning } from '@nextcloud/dialogs'
import { n, t } from '@nextcloud/l10n'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { fetchEntry, fetchWeather, saveEntry } from '../../src/api.js'
import { useSettingsStore } from '../../src/stores/settings.js'
import { draftKey, readDraft, writeDraft } from '../../src/utils/drafts.js'
import TodayView from '../../src/views/TodayView.vue'

vi.mock('@nextcloud/auth', async (original) => ({
	...await original(),
	getCurrentUser: () => ({ uid: 'anna' }),
}))
vi.mock('@nextcloud/dialogs', () => ({ showWarning: vi.fn() }))
vi.mock('../../src/api.js', () => ({
	fetchEntry: vi.fn(),
	saveEntry: vi.fn(),
	fetchWeather: vi.fn(),
	fetchSummary: vi.fn(() => Promise.resolve({ streak: 0, longest: 0, total: 0, months: [] })),
}))
vi.mock('../../src/utils/tabs.js', () => ({ tabId: 'me', openTabs: vi.fn(async () => new Set(['me'])), announce: vi.fn() }))

const TODAY = '2023-03-10'
const BEFORE = '2023-03-09'

/** Keeps entries and their versions the way the app's server does */
const server = {
	days: new Map(),
	writes: 0,
	put(date, fields) {
		const entry = { date, content: '', mood: null, moodWord: null, activities: [], place: null, prompts: [], weather: null, ...fields, version: `v${++this.writes}` }
		this.days.set(date, entry)
		return entry
	},
	async save(date, { base, ...fields }) {
		const current = this.days.get(date)
		if (base !== (current?.version ?? '')) {
			throw Object.assign(new Error('conflict'), { response: { status: 409, data: { entry: current ?? null } } })
		}
		return this.put(date, { ...current, ...fields })
	},
}

const Editor = {
	name: 'EntryEditor',
	props: ['modelValue'],
	emits: ['update:modelValue'],
	methods: { setContent() {} },
	render() {
		return h('textarea', { value: this.modelValue, onInput: (event) => this.$emit('update:modelValue', event.target.value) })
	},
}

let wrapper
let router

const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
/** Longer than the pause after which what was typed is saved */
const pause = () => tick(1000)

async function open(path = '/') {
	const nothing = { render: () => null }
	router = createRouter({
		history: createMemoryHistory(),
		routes: [
			{ path: '/', name: 'today', component: TodayView },
			{ path: '/day/:date', name: 'day', component: TodayView },
			{ path: '/journal', name: 'journal', component: nothing },
			{ path: '/years', name: 'oneDay', component: nothing },
		],
	})
	router.push(path)
	await router.isReady()
	wrapper = mount({ render: () => h(RouterView) }, {
		global: {
			plugins: [router, createPinia()],
			mocks: { t, n },
			stubs: {
				WeekStrip: true,
				MoodPicker: true,
				ActivityPicker: true,
				DayPlace: true,
				DayAttachments: true,
				DayContext: true,
				OnThisDayList: true,
				EntryEditor: Editor,
			},
		},
	})
	await tick()
}

const editor = () => wrapper.find('textarea')
const write = (text) => editor().setValue(text)
const status = () => wrapper.find('.today__status').text()
const button = (name) => wrapper.findAll('button').find((b) => b.text() === name)
const press = async (name) => {
	await button(name).trigger('click')
	await tick()
}
const sent = () => vi.mocked(saveEntry).mock.calls.map(([date, payload]) => [date, payload.content, payload.base])
const draft = (date = TODAY) => readDraft(draftKey('anna', date, 'me'))
const offline = () => vi.mocked(saveEntry).mockRejectedValue(new Error('offline'))
const online = () => vi.mocked(saveEntry).mockImplementation((date, payload) => server.save(date, payload))

beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(new Date(`${TODAY}T12:00:00`))
	setActivePinia(createPinia())
	window.localStorage.clear()
	server.days.clear()
	server.writes = 0
	vi.mocked(fetchEntry).mockReset().mockImplementation(async (date) => server.days.get(date) ?? null)
	vi.mocked(saveEntry).mockReset()
	online()
	vi.mocked(fetchWeather).mockReset()
	vi.mocked(showWarning).mockReset()
	vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
	wrapper.unmount()
	vi.useRealTimers()
	vi.restoreAllMocks()
})

describe('writing a day', () => {
	it('shows the entry and saves what is written on top of its version', async () => {
		server.put(TODAY, { content: 'Morning' })
		await open()

		expect(editor().element.value).toBe('Morning')
		await write('Morning, and a walk')
		expect(draft().content).toBe('Morning, and a walk')
		expect(sent()).toEqual([])
		await pause()

		expect(sent()).toEqual([[TODAY, 'Morning, and a walk', 'v1']])
		expect(status()).toBe('Saved')
		expect(draft()).toBeNull()
	})

	it('keeps a draft and tries again while the server cannot be reached', async () => {
		await open()
		offline()

		await write('Unheard')
		await pause()

		expect(status()).toContain('Not saved yet. Your text is kept on this device')
		expect(draft().content).toBe('Unheard')
		online()
		await tick(5000)

		expect(server.days.get(TODAY).content).toBe('Unheard')
		expect(draft()).toBeNull()
	})

	it('sends what was typed while a save was under way afterwards', async () => {
		await open()
		let answer
		vi.mocked(saveEntry).mockImplementationOnce((date, payload) => new Promise((resolve) => {
			answer = () => resolve(server.save(date, payload))
		}))

		await write('One')
		await pause()
		await write('One, two')
		await pause()
		expect(sent()).toHaveLength(1)
		answer()
		await pause()

		expect(sent()).toEqual([[TODAY, 'One', ''], [TODAY, 'One, two', 'v1']])
		expect(draft()).toBeNull()
	})

	it('does not save a question the app put there', async () => {
		await open()

		await press('Answer')
		await pause()

		expect(sent()).toEqual([])
		expect(draft()).toBeNull()
	})
})

describe('a day changed somewhere else', () => {
	async function conflict() {
		server.put(TODAY, { content: 'Base' })
		await open()
		server.put(TODAY, { content: 'From the phone' })
		await write('From here')
		await pause()
	}

	it('overwrites nothing and shows both versions', async () => {
		await conflict()

		expect(server.days.get(TODAY).content).toBe('From the phone')
		expect(wrapper.findAll('.today__other').map((v) => v.text())).toEqual(['From here', 'From the phone'])
		expect(status()).toContain('Not saved: this day was also changed somewhere else.')
		await write('From here, more')
		await tick(20000)
		expect(sent()).toHaveLength(1)
		expect(draft().content).toBe('From here, more')
	})

	it('can keep both', async () => {
		await conflict()

		await press('Keep both')
		await pause()

		expect(server.days.get(TODAY).content).toBe('From the phone\n\nFrom here')
		expect(editor().element.value).toBe('From the phone\n\nFrom here')
		expect(wrapper.find('.today__conflict').exists()).toBe(false)
	})

	it('can keep what is here', async () => {
		await conflict()

		await press('Keep what I see here')
		await pause()

		expect(server.days.get(TODAY).content).toBe('From here')
		expect(draft()).toBeNull()
	})

	it('can keep the other version', async () => {
		await conflict()

		await press('Keep the other version')
		await pause()

		expect(editor().element.value).toBe('From the phone')
		expect(server.days.get(TODAY).content).toBe('From the phone')
		expect(sent()).toHaveLength(1)
		expect(draft()).toBeNull()
	})

	it('is not one when only the answer to the own write got lost', async () => {
		await open()
		vi.mocked(saveEntry).mockImplementationOnce(async (date, payload) => {
			await server.save(date, payload)
			throw new Error('answer lost')
		})

		await write('Once')
		await pause()
		await write('Once more')
		await pause()

		expect(wrapper.find('.today__conflict').exists()).toBe(false)
		expect(server.days.get(TODAY).content).toBe('Once more')
		expect(draft()).toBeNull()
	})
})

describe('leaving a day', () => {
	it('saves it before the next one is shown', async () => {
		server.put(BEFORE, { content: 'Yesterday' })
		await open()

		await write('Quickly gone')
		await router.push(`/day/${BEFORE}`)
		await tick()

		expect(server.days.get(TODAY).content).toBe('Quickly gone')
		expect(editor().element.value).toBe('Yesterday')
		expect(showWarning).not.toHaveBeenCalled()
	})

	it('says so when the text is only kept in the browser', async () => {
		await open()
		offline()

		await write('For later')
		await router.push('/journal')

		expect(router.currentRoute.value.name).toBe('journal')
		expect(vi.mocked(showWarning).mock.calls[0][0]).toContain('is not saved yet')
		expect(draft().content).toBe('For later')
	})

	it('waits for a yes when neither server nor browser can keep the text', async () => {
		await open()
		offline()
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('full')
		})

		await write('Nowhere')
		await router.push('/journal')
		await tick()

		expect(router.currentRoute.value.name).toBe('today')
		await press('Leave and lose the text')
		expect(router.currentRoute.value.name).toBe('journal')
	})
})

describe('opening a day', () => {
	const leave = (content, base, date = TODAY) => writeDraft(draftKey('anna', date, 'me'), { content, mood: null, moodWord: '', base, at: 1 })

	it('saves what was left in the browser', async () => {
		server.put(TODAY, { content: 'Start' })
		leave('Start, and more', 'v1')
		await open()

		expect(editor().element.value).toBe('Start, and more')
		await pause()
		expect(server.days.get(TODAY).content).toBe('Start, and more')
		expect(draft()).toBeNull()
	})

	it('asks first when the entry has moved on since', async () => {
		server.put(TODAY, { content: 'Newer' })
		leave('Older idea', 'v0')
		await open()
		await pause()

		expect(wrapper.find('.today__conflict').exists()).toBe(true)
		expect(sent()).toEqual([])
	})

	it('writes on in the draft without a connection', async () => {
		vi.mocked(fetchEntry).mockRejectedValue(new Error('offline'))
		leave('On the train', '')
		await open()

		expect(editor().element.value).toBe('On the train')
		expect(status()).toContain('Not saved yet')
		await tick(5000)
		expect(server.days.get(TODAY).content).toBe('On the train')
	})

	it('asks again by itself for a day that did not load', async () => {
		server.put(TODAY, { content: 'Back again' })
		vi.mocked(fetchEntry).mockRejectedValueOnce(new Error('offline'))
		await open()

		expect(wrapper.text()).toContain('This day could not be loaded')
		await tick(3000)

		expect(editor().element.value).toBe('Back again')
	})
})

describe('what else belongs to a day', () => {
	const part = (name) => wrapper.findComponent({ name })

	it('is saved like the text', async () => {
		await open()
		useSettingsStore().places = true
		await tick()

		part('MoodPicker').vm.$emit('update:modelValue', 4)
		part('MoodPicker').vm.$emit('update:word', 'calm')
		part('ActivityPicker').vm.$emit('update:modelValue', ['walk'])
		part('DayPlace').vm.$emit('update:modelValue', { name: 'Smallby' })
		part('DayContext').vm.$emit('insert', 'Watched a film')
		await pause()

		expect(server.days.get(TODAY)).toMatchObject({ mood: 4, moodWord: 'calm', activities: ['walk'], place: { name: 'Smallby' }, content: 'Watched a film' })
	})

	it('has the weather of its place looked up once', async () => {
		const place = { name: 'Smallby', lat: 52.1, lon: 13.5 }
		const rain = { code: 61, min: 3, max: 4 }
		server.put(TODAY, { content: 'Wet', place })
		vi.mocked(fetchWeather).mockResolvedValue(rain)
		vi.mocked(fetchEntry).mockImplementation(async (date) => {
			// The switches are there before the entry is
			Object.assign(useSettingsStore(), { places: true, weather: true })
			return server.days.get(date)
		})

		await open()
		await tick()

		expect(fetchWeather).toHaveBeenCalledTimes(1)
		expect(part('DayPlace').props('weather')).toEqual(rain)
	})
})

describe('a new day', () => {
	const midnight = async () => {
		vi.setSystemTime(new Date('2023-03-11T00:30:00'))
		window.dispatchEvent(new Event('focus'))
		await tick()
	}

	it('opens by itself on a page left alone', async () => {
		server.put(TODAY, { content: 'Yesterday by now' })
		await open()

		await midnight()

		expect(router.currentRoute.value.name).toBe('today')
		expect(editor().element.value).toBe('')
	})

	it('waits while somebody is writing', async () => {
		await open()
		await write('Late')

		await midnight()

		expect(wrapper.text()).toContain('A new day has begun')
		expect(editor().element.value).toBe('Late')
		await pause()
		expect(server.days.get(TODAY).content).toBe('Late')
	})
})
