import { showError, showSuccess } from '@nextcloud/dialogs/toast'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchSettings, saveSettings } from '../../src/api.js'
import { useSettingsStore } from '../../src/stores/settings.js'
import { mergeList } from '../../src/utils/lists.js'

vi.mock('../../src/api.js', () => ({ fetchSettings: vi.fn(), saveSettings: vi.fn() }))
vi.mock('@nextcloud/dialogs/toast', () => ({
	showError: vi.fn(() => ({ hideToast: vi.fn() })),
	showSuccess: vi.fn(() => ({ hideToast: vi.fn() })),
}))
vi.mock('@nextcloud/initial-state', () => ({
	loadState: () => ({ places: true, weather: true, map: true, mood: true, templates: [] }),
}))

const offline = () => Promise.reject(new Error('offline'))
const shown = (store) => [store.places, store.weather, store.map]

describe('saving settings', () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		saveSettings.mockReset()
		showError.mockClear()
		showSuccess.mockClear()
		vi.spyOn(console, 'error').mockImplementation(() => {})
	})

	it('takes over what the server decided or derived', async () => {
		saveSettings.mockResolvedValue({ map: false, mapChanged: false })
		const store = useSettingsStore()
		store.mapChanged = true
		await store.update({ map: false })
		expect([store.map, store.mapChanged]).toEqual([false, false])
	})

	it('shows the map as off and says why when its service changed meanwhile', async () => {
		saveSettings.mockResolvedValue({ map: false, mapServices: 'other' })
		const store = useSettingsStore()
		store.map = store.server.map = false
		await store.update({ map: true })
		// What the page showed goes with the agreement
		expect(saveSettings).toHaveBeenCalledWith({ map: true, mapServices: '' })
		expect([store.map, store.mapStale]).toEqual([false, true])
		expect(showSuccess).not.toHaveBeenCalled()
		expect(showError).toHaveBeenCalledWith(expect.stringContaining('Reload the page'))
	})

	it('learns that the map was switched off elsewhere', async () => {
		fetchSettings.mockResolvedValue({ places: true, weather: true, map: false })
		const store = useSettingsStore()
		expect(await store.refresh()).toBe(true)
		expect(store.map).toBe(false)
	})

	it('says when the server cannot be asked', async () => {
		fetchSettings.mockImplementationOnce(offline)
		expect(await useSettingsStore().refresh()).toBe(false)
	})

	it('does not say saved when the server does not know the setting', async () => {
		// As an older version answers right after an update by hand
		saveSettings.mockResolvedValue({ mood: true })
		const store = useSettingsStore()
		await store.update({ dailyQuestions: ['Why?'] })
		expect(store.saveState).toBe('error')
		expect(showSuccess).not.toHaveBeenCalled()
		// What was written stays, to be saved again
		expect(store.dailyQuestions).toEqual(['Why?'])

		saveSettings.mockResolvedValue({ dailyQuestions: ['Why?'] })
		await store.update({ dailyQuestions: ['Why?'] })
		expect(store.saveState).toBe('saved')
	})

	it('does not say saved when an older server drops part of a template', async () => {
		// 0.2.0 takes templates, but knows neither "hidden" nor the questions
		const removed = { id: 'five-minutes', title: 'Short', questions: ['Why?'], hidden: true }
		saveSettings.mockResolvedValue({ templates: [{ id: 'five-minutes', title: 'Short', questions: ['Why?'] }] })
		const store = useSettingsStore()
		await store.update({ templates: [removed] })
		expect(store.saveState).toBe('error')
		expect(showSuccess).not.toHaveBeenCalled()
		expect(store.templates).toEqual([removed])

		saveSettings.mockResolvedValue({ templates: [removed], dailyQuestions: [] })
		await store.update({ templates: [removed] })
		expect(store.saveState).toBe('saved')
	})

	it('switches weather and map off with the places', async () => {
		const store = useSettingsStore()
		await store.update({ places: false })
		expect(saveSettings).toHaveBeenCalledWith({ places: false, weather: false, map: false })
		expect(shown(store)).toEqual([false, false, false])
		expect(store.saveState).toBe('saved')
	})

	it('shows a switch as it is when it could not be saved, and keeps saying so', async () => {
		saveSettings.mockImplementationOnce(offline)
		const store = useSettingsStore()
		await store.update({ places: false })
		expect(shown(store)).toEqual([true, true, true])
		expect(store.saveState).toBe('error')

		// something else that works does not make it saved
		await store.update({ mood: false })
		expect(store.saveState).toBe('error')

		await store.update({ places: false })
		expect(shown(store)).toEqual([false, false, false])
		expect(store.saveState).toBe('saved')
	})

	it('says with a toast whether it was saved', async () => {
		const store = useSettingsStore()
		await store.update({ mood: false })
		expect(showSuccess).toHaveBeenCalledWith('Saved')
		expect(showError).not.toHaveBeenCalled()

		saveSettings.mockImplementationOnce(offline)
		await store.update({ mood: true })
		expect(store.mood).toBe(false)
		expect(showError).toHaveBeenCalledWith('The settings could not be saved. Try again later.')
		expect(showSuccess).toHaveBeenCalledTimes(1)
	})

	it('takes a toast away when the next one says the same or better', async () => {
		const store = useSettingsStore()
		saveSettings.mockImplementationOnce(offline)
		await store.update({ mood: false })
		const error = showError.mock.results[0].value

		// another setting works, the first one is still not saved
		await store.update({ places: false })
		const first = showSuccess.mock.results[0].value
		expect(error.hideToast).not.toHaveBeenCalled()

		await store.update({ mood: false })
		expect(first.hideToast).toHaveBeenCalled()
		expect(error.hideToast).toHaveBeenCalled()
	})

	it('keeps what was typed, with the error, until it is saved', async () => {
		saveSettings.mockImplementationOnce(offline)
		const store = useSettingsStore()
		const templates = [{ id: 't', title: 'Evening', questions: ['And?'] }]
		await store.update({ templates })
		await store.update({ mood: false })
		store.resetStatus()
		expect(store.templates).toEqual(templates)
		expect(store.saveState).toBe('error')

		await store.update({ templates })
		expect(store.saveState).toBe('saved')
	})

	it('keeps what is not saved yet when an import brings settings', async () => {
		saveSettings.mockImplementationOnce(offline)
		const store = useSettingsStore()
		const mine = { id: 't', title: 'Evening', questions: ['And?'] }
		const imported = { id: 'i', title: 'Morning', questions: ['Now?'] }
		await store.update({ templates: [mine] })

		// the server does not have mine
		store.fromServer({ templates: [], mood: false })
		expect(store.templates).toEqual([mine])
		expect(store.mood).toBe(false)

		store.fromServer({ templates: [imported] })
		expect(store.templates).toEqual([imported, mine])
		expect(store.saveState).toBe('error')
	})

	it('takes over an import where nothing waits to be saved', () => {
		const store = useSettingsStore()
		const imported = { id: 'i', title: 'Morning', questions: ['Now?'] }
		store.fromServer({ templates: [imported] })
		expect(store.templates).toEqual([imported])
	})

	// Stores a change as the server does: a list only as far as it was changed
	const storeOn = (server, { base, ...change }) => {
		for (const [key, value] of Object.entries(change)) {
			server[key] = base?.[key] ? mergeList(base[key], server[key] ?? [], value) : value
		}
		// The server answers with all its settings
		return { dailyQuestions: [], ...server }
	}

	// The first save waits until it is let go
	const slowServer = () => {
		const server = { templates: [] }
		let release
		const held = new Promise((resolve) => {
			release = resolve
		})
		saveSettings.mockImplementationOnce(async (change) => {
			await held
			return storeOn(server, change)
		})
		saveSettings.mockImplementation(async (change) => storeOn(server, change))
		const importOf = (template) => async () => {
			server.templates = [...server.templates, template]
			return { settings: { templates: [...server.templates] } }
		}
		return { server, release, importOf }
	}
	const prompt = (id) => ({ id, title: id, questions: ['?'] })
	const ids = (templates) => templates.map((template) => template.id)

	it('imports after the change under way, so that neither is lost', async () => {
		const { server, release, importOf } = slowServer()
		const store = useSettingsStore()
		store.update({ templates: [prompt('mine')] })
		const done = store.runOnServer(importOf(prompt('imported')))
		release()
		await done
		expect(ids(server.templates)).toEqual(['mine', 'imported'])
		expect(ids(store.templates)).toEqual(['mine', 'imported'])
		expect(store.saveState).toBe('saved')
	})

	it('sends a list changed during an import together with what it brought', async () => {
		const { server, release, importOf } = slowServer()
		const store = useSettingsStore()
		store.update({ mood: false })
		const done = store.runOnServer(importOf(prompt('imported')))
		const saved = store.update({ templates: [prompt('typed meanwhile')] })
		release()
		await done
		await saved
		expect(ids(server.templates)).toEqual(['imported', 'typed meanwhile'])
		expect(ids(store.templates)).toEqual(['imported', 'typed meanwhile'])
	})

	it('keeps what another device added, and shows it', async () => {
		const server = { templates: [prompt('elsewhere')] }
		saveSettings.mockImplementation(async (change) => storeOn(server, change))
		const store = useSettingsStore()
		await store.update({ templates: [prompt('mine')] })
		expect(ids(server.templates)).toEqual(['elsewhere', 'mine'])
		expect(ids(store.templates)).toEqual(['elsewhere', 'mine'])

		// removing mine leaves the other one
		await store.update({ templates: [prompt('elsewhere')] })
		expect(ids(server.templates)).toEqual(['elsewhere'])
	})

	it('does not remove it with the change that was waiting meanwhile', async () => {
		const { server, release } = slowServer()
		server.templates = [prompt('elsewhere')]
		const store = useSettingsStore()
		store.update({ templates: [prompt('one')] })
		const second = store.update({ templates: [prompt('one'), prompt('two')] })
		release()
		await second
		expect(ids(server.templates)).toEqual(['elsewhere', 'one', 'two'])
		expect(ids(store.templates)).toEqual(['elsewhere', 'one', 'two'])
	})

	it('merges lists like the server', () => {
		const item = (id, title) => ({ id, title })
		const start = [item('a', 'A'), item('b', 'B')]
		const there = [...start, item('c', 'elsewhere')]
		expect(mergeList(start, there, [...start, item('d', 'mine')])).toEqual([...there, item('d', 'mine')])
		expect(mergeList(start, [item('a', 'A elsewhere'), item('b', 'B')], [item('a', 'A')])).toEqual([item('a', 'A elsewhere')])
		expect(mergeList(start, [item('a', 'A')], start)).toEqual([item('a', 'A')])
		expect(mergeList(start, [item('a', 'A'), item('b', 'B elsewhere')], [item('a', 'A')])).toEqual([item('a', 'A'), item('b', 'B elsewhere')])
		expect(mergeList(
			[{ id: 'a', name: '', hidden: false }],
			[{ id: 'a', name: 'Run', hidden: false }],
			[{ id: 'a', name: '', hidden: true }],
		)).toEqual([{ id: 'a', name: 'Run', hidden: true }])
	})

	it('goes on saving after a failed import', async () => {
		const store = useSettingsStore()
		await expect(store.runOnServer(offline)).rejects.toThrow('offline')
		await store.update({ mood: false })
		expect(saveSettings).toHaveBeenCalledWith({ mood: false })
		expect(store.saveState).toBe('saved')
	})

	it('lets a later change of the same switch decide', async () => {
		saveSettings.mockImplementationOnce(offline)
		const store = useSettingsStore()
		store.update({ mood: false })
		await store.update({ mood: true })
		expect(store.mood).toBe(true)
		expect(store.saveState).toBe('saved')
	})
})
