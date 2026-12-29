import { n, t } from '@nextcloud/l10n'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { markTourSeen } from '../../src/api.js'
import WelcomeTour from '../../src/components/WelcomeTour.vue'
import { useSettingsStore } from '../../src/stores/settings.js'
import { useTourStore } from '../../src/stores/tour.js'
import { markAround, placeCard } from '../../src/utils/tourPlace.js'

vi.mock('../../src/api.js', () => ({ markTourSeen: vi.fn() }))
vi.mock('@nextcloud/initial-state', () => ({ loadState: (app, key, fallback) => key === 'tour' ? true : fallback }))

const NcButton = { template: '<button type="button"><slot /></button>' }

let route
const push = vi.fn(async (to) => {
	route.name = to.name ?? to.slice(1)
})
let app
let tour
const open = async () => {
	tour = mount(WelcomeTour, {
		attachTo: app,
		global: { stubs: { NcButton, teleport: true }, mocks: { t, n, $route: route, $router: { push } } },
	})
	await flushPromises()
	return tour
}
const press = async (label) => {
	await tour.findAll('button').find((button) => button.text() === label).trigger('click')
	await flushPromises()
}
const labels = () => tour.findAll('button').map((button) => button.text())
const title = () => tour.find('h2').text()
const escape = async () => {
	window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
	await flushPromises()
}

/** Walks to the last step; which pages and titles it went past */
const walk = async () => {
	const seen = [[route.name, title()]]
	while (labels().includes('Next')) {
		await press('Next')
		seen.push([route.name, title()])
	}
	return seen
}

describe('welcome tour', () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		Object.assign(useSettingsStore(), { mood: true, askActivities: true, statistics: true })
		markTourSeen.mockReset()
		push.mockClear()
		route = reactive({ name: 'settings', fullPath: '/settings' })
		app = document.createElement('div')
		document.body.append(app)
	})

	afterEach(() => {
		tour?.unmount()
		tour = null
		document.body.innerHTML = ''
	})

	it('goes through the pages and ends on today', async () => {
		await open()
		expect(title()).toBe('Welcome to Cloudink')
		expect(tour.find('img').attributes('src')).toContain('/img/logo.svg')
		expect(labels()).toEqual(['Skip tour', 'Next'])

		expect(await walk()).toEqual([
			['today', 'Welcome to Cloudink'],
			['today', 'Write here'],
			['today', 'How was your day?'],
			['today', 'More about the day'],
			['journal', 'Your journal'],
			['onThisDay', 'Looking back'],
			['settings', 'Make it yours'],
			['privacy', 'Good to know'],
			['settings', 'That is the tour'],
		])
		expect(labels()).toEqual(['Back', 'Start writing'])
		expect(markTourSeen).not.toHaveBeenCalled()

		await press('Start writing')
		expect(useTourStore().open).toBe(false)
		expect(markTourSeen).toHaveBeenCalledOnce()
		expect(push).toHaveBeenLastCalledWith({ name: 'today' })
	})

	it('says that the entries are not end-to-end encrypted', async () => {
		await open()
		while (title() !== 'Good to know') {
			await press('Next')
		}
		expect(tour.text()).toContain('not end-to-end encrypted')
	})

	it('leaves out what is switched off', async () => {
		Object.assign(useSettingsStore(), { mood: false, askActivities: false, statistics: false })
		await open()
		const titles = []
		const texts = []
		do {
			titles.push(title())
			texts.push(tour.text())
			await press('Next')
		} while (labels().includes('Next'))
		expect(titles).not.toContain('How was your day?')
		expect(texts.join()).not.toContain('Tap what you did')
		expect(texts.join()).not.toContain('statistics')
	})

	it('goes back a step, also to the page before', async () => {
		await open()
		while (title() !== 'Your journal') {
			await press('Next')
		}
		await press('Back')
		expect(title()).toBe('More about the day')
		expect(route.name).toBe('today')
	})

	it.each([['Skip tour', () => press('Skip tour')], ['Escape', escape]])('goes back to where it was started after "%s"', async (name, leave) => {
		await open()
		await press('Next')
		await leave()
		expect(useTourStore().open).toBe(false)
		expect(markTourSeen).toHaveBeenCalledOnce()
		expect(push).toHaveBeenLastCalledWith('/settings')
	})

	it('shuts off what is behind it, and opens it again', async () => {
		await open()
		expect(app.inert).toBeFalsy()
		const other = document.createElement('div')
		tour.unmount()
		document.body.append(other)
		await open()
		expect(other.inert).toBe(true)
		await press('Skip tour')
		expect(other.inert).toBe(false)
	})

	it('waits while another dialog is open', async () => {
		const behind = document.createElement('div')
		const dialog = document.createElement('div')
		dialog.className = 'modal-mask'
		document.body.append(behind, dialog)
		await open()
		expect(tour.find('.tour').isVisible()).toBe(false)
		expect(behind.inert).toBeFalsy()
		expect(dialog.inert).toBeFalsy()
		await escape()
		expect(markTourSeen).not.toHaveBeenCalled()

		dialog.remove()
		await new Promise((resolve) => setTimeout(resolve, 250))
		expect(tour.find('.tour').isVisible()).toBe(true)
		expect(behind.inert).toBe(true)
	})

	it('also shuts off what is put on the page later', async () => {
		await open()
		const late = document.createElement('div')
		const dialog = document.createElement('div')
		dialog.innerHTML = '<div class="modal-mask" style="display: none"></div>'
		document.body.append(late, dialog)
		await flushPromises()
		expect(late.inert).toBe(true)
		expect(dialog.inert).toBeFalsy()
		await press('Skip tour')
		expect(late.inert).toBe(false)
	})

	it('keeps Tab within its buttons', async () => {
		await open()
		const tab = async (shiftKey) => {
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey }))
			return document.activeElement.textContent.trim()
		}
		expect(document.activeElement.textContent.trim()).toBe('Next')
		expect(await tab(false)).toBe('Skip tour')
		expect(await tab(false)).toBe('Next')
		expect(await tab(true)).toBe('Skip tour')
		expect(await tab(true)).toBe('Next')
	})

	it('ends when the browser goes to another page, and stays there', async () => {
		await open()
		while (title() !== 'Your journal') {
			await press('Next')
		}
		push.mockClear()
		route.name = 'today'
		await flushPromises()
		expect(useTourStore().open).toBe(false)
		expect(markTourSeen).toHaveBeenCalledOnce()
		expect(push).not.toHaveBeenCalled()
	})

	it('goes on where it was after a lock, and back to where it began', async () => {
		await open()
		await press('Next')
		await press('Next')
		// The lock takes the tour away; unlocked, the page is still the one it was on
		tour.unmount()
		route.fullPath = '/'
		await open()
		expect(title()).toBe('How was your day?')
		await press('Skip tour')
		expect(push).toHaveBeenLastCalledWith('/settings')

		// Opened again, it starts from the beginning
		tour.unmount()
		useTourStore().show()
		await open()
		expect(title()).toBe('Welcome to Cloudink')
	})

	it('can be opened again', async () => {
		const store = useTourStore()
		await store.close()
		store.show()
		expect(store.open).toBe(true)
	})

	it('closes even when the server cannot remember it', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {})
		markTourSeen.mockRejectedValue(new Error('offline'))
		const store = useTourStore()
		await store.close()
		expect(store.open).toBe(false)
	})
})

const box = (left, top, width, height) => ({
	getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }),
})
const view = { width: 1200, height: 800 }
const card = { width: 380, height: 250 }
/** Whether the card would lie on the mark */
const covers = (at, mark, size = card) => at.left < mark.right && at.left + size.width > mark.left
	&& at.top < mark.bottom && at.top + size.height > mark.top

describe('where the tour draws', () => {
	it('marks all parts of a step with one box', () => {
		expect(markAround([box(100, 100, 200, 50), box(100, 200, 300, 50), box(0, 0, 0, 0)], view))
			.toEqual({ left: 94, top: 94, width: 312, height: 162, right: 406, bottom: 256 })
	})

	it('cuts the box to the window, and leaves it out when nothing shows', () => {
		expect(markAround([box(0, 700, 1200, 600)], view)).toMatchObject({ left: 2, right: 1198, bottom: 798 })
		expect(markAround([box(0, 900, 100, 100)], view)).toBe(null)
		expect(markAround([], view)).toBe(null)
	})

	it.each([
		['below', box(400, 50, 400, 100)],
		['above', box(400, 600, 400, 100)],
		['right of it', box(100, 100, 400, 600)],
		['left of it', box(700, 100, 400, 600)],
	])('puts the card %s without covering the mark', (side, element) => {
		const mark = markAround([element], view)
		const at = placeCard(mark, card, view)
		expect(covers(at, mark)).toBe(false)
		expect(at.top).toBeGreaterThanOrEqual(16)
		expect(at.top + card.height).toBeLessThanOrEqual(view.height - 16)
		expect(at.left).toBeGreaterThanOrEqual(16)
		expect(at.left + card.width).toBeLessThanOrEqual(view.width - 16)
	})

	it('takes a corner when the mark fills the window', () => {
		expect(placeCard(markAround([box(0, 0, 1200, 800)], view), card, view)).toEqual({ top: 534, left: 804 })
	})

	it('takes the emptier end of a narrow screen', () => {
		const phone = { width: 375, height: 700 }
		expect(placeCard(markAround([box(10, 20, 355, 200)], phone), card, phone)).toEqual({ top: 434, left: 16 })
		expect(placeCard(markAround([box(10, 450, 355, 200)], phone), card, phone)).toEqual({ top: 16, left: 16 })
	})
})
