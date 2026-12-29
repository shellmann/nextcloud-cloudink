import { n, t } from '@nextcloud/l10n'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchLock, removeLock, resetLock, saveLock, unlockPin } from '../../src/api.js'
import LockScreen from '../../src/components/LockScreen.vue'
import LockSettings from '../../src/components/LockSettings.vue'
import { useLockStore } from '../../src/stores/lock.js'
import { useRecordingsStore } from '../../src/stores/recordings.js'

const initial = { enabled: true, after: 5 }

vi.mock('@nextcloud/initial-state', () => ({
	loadState: (app, key, fallback) => (key === 'lock' ? { ...initial } : fallback),
}))
vi.mock('@nextcloud/auth', async (original) => ({
	...await original(),
	getCurrentUser: () => ({ uid: 'anna' }),
}))
vi.mock('@nextcloud/dialogs/toast', () => ({ showSuccess: vi.fn() }))
vi.mock('../../src/api.js', () => ({
	fetchLock: vi.fn(),
	removeLock: vi.fn(),
	resetLock: vi.fn(),
	saveLock: vi.fn(),
	unlockPin: vi.fn(),
}))

const MINUTE = 60000
const refused = (status, data) => Object.assign(new Error('refused'), { response: { status, data } })
const global = { mocks: { t, n }, stubs: { teleport: true } }

beforeEach(() => {
	initial.enabled = true
	initial.after = 5
	setActivePinia(createPinia())
	vi.resetAllMocks()
	vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
	vi.useRealTimers()
	document.body.className = ''
})

describe('when the page locks', () => {
	it('asks for the PIN when the page is opened and builds nothing before', () => {
		const lock = useLockStore()

		expect(lock.locked).toBe(true)
		expect(lock.opened).toBe(false)
	})

	it('does not ask without a PIN', () => {
		initial.enabled = false
		const lock = useLockStore()
		lock.check()

		expect(lock.locked).toBe(false)
		expect(lock.opened).toBe(true)
	})

	it('locks after the time without input, also with input as the first sign after it', async () => {
		vi.useFakeTimers()
		vi.mocked(unlockPin).mockResolvedValue({ enabled: true, after: 5 })
		const lock = useLockStore()
		await lock.unlock('1234')

		vi.advanceTimersByTime(4 * MINUTE)
		lock.touch()
		vi.advanceTimersByTime(4 * MINUTE)
		lock.check()
		expect(lock.locked).toBe(false)

		// Asleep: the first movement must not count as having been there
		vi.advanceTimersByTime(2 * MINUTE)
		lock.touch()
		expect(lock.locked).toBe(true)
		// The page stays as it is underneath
		expect(lock.opened).toBe(true)
	})

	it('does not lock while a voice note is recorded', async () => {
		vi.useFakeTimers()
		vi.mocked(unlockPin).mockResolvedValue({ enabled: true, after: 1 })
		const lock = useLockStore()
		await lock.unlock('1234')
		useRecordingsStore().live = true

		for (let i = 0; i < 60; i++) {
			vi.advanceTimersByTime(5000)
			lock.check()
		}

		expect(lock.locked).toBe(false)
	})

	it('stays locked when the PIN is not accepted', async () => {
		vi.mocked(unlockPin).mockRejectedValue(refused(403, { left: 4 }))
		const lock = useLockStore()

		await expect(lock.unlock('0000')).rejects.toThrow()

		expect(lock.locked).toBe(true)
		expect(lock.opened).toBe(false)
	})

	it('follows the other tabs and the server', async () => {
		vi.mocked(unlockPin).mockResolvedValue({ enabled: true, after: 5 })
		vi.mocked(fetchLock).mockResolvedValue({ enabled: false, after: 5 })
		const lock = useLockStore()
		await lock.unlock('1234')
		lock.listen()
		const other = new BroadcastChannel('cloudink-lock')

		other.postMessage('lock')
		await vi.waitFor(() => expect(lock.locked).toBe(true))
		// Switched off in another tab
		other.postMessage('changed')
		await vi.waitFor(() => expect(lock.locked).toBe(false))
		other.close()
	})
})

describe('the lock screen', () => {
	const open = () => mount(LockScreen, { global, attachTo: document.body })

	async function enter(wrapper, pin) {
		await wrapper.find('#cloudink-lock-pin').setValue(pin)
		await wrapper.find('form').trigger('submit')
		await flushPromises()
	}

	it('is a named dialog that hides the rest and takes the focus', async () => {
		const wrapper = open()
		await flushPromises()

		expect(wrapper.find('[role="dialog"]').attributes('aria-labelledby')).toBe('cloudink-lock-title')
		expect(wrapper.text()).toContain('It is not encryption')
		expect(document.body.classList.contains('cloudink-locked')).toBe(true)
		expect(document.activeElement.id).toBe('cloudink-lock-pin')
		wrapper.unmount()
		expect(document.body.classList.contains('cloudink-locked')).toBe(false)
	})

	it('lets no key reach the hidden page, such as the focus trap of an open dialog', async () => {
		const trap = vi.fn()
		document.addEventListener('keydown', trap, true)
		const press = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
		const wrapper = open()

		press()
		expect(trap).not.toHaveBeenCalled()

		wrapper.unmount()
		press()
		expect(trap).toHaveBeenCalledTimes(1)
		document.removeEventListener('keydown', trap, true)
	})

	it('says how many attempts are left, and then waits', async () => {
		vi.useFakeTimers()
		const wrapper = open()
		vi.mocked(unlockPin).mockRejectedValueOnce(refused(403, { left: 1 }))
		await enter(wrapper, '0000')
		expect(wrapper.find('[role="alert"]').text()).toContain('1 attempt left')
		expect(wrapper.find('#cloudink-lock-pin').element.value).toBe('')

		vi.mocked(unlockPin).mockRejectedValueOnce(refused(429, { wait: 60 }))
		await enter(wrapper, '0000')
		expect(wrapper.find('[role="alert"]').text()).toContain('1 minute')
		expect(wrapper.find('button[type="submit"]').element.disabled).toBe(true)
		await enter(wrapper, '1234')
		expect(unlockPin).toHaveBeenCalledTimes(2)

		await vi.advanceTimersByTimeAsync(60000)
		expect(wrapper.find('button[type="submit"]').element.disabled).toBe(false)
		wrapper.unmount()
	})

	it('says so when the PIN could not be checked, and stays locked', async () => {
		vi.mocked(unlockPin).mockRejectedValue(new Error('offline'))
		const wrapper = open()

		await enter(wrapper, '1234')

		expect(wrapper.find('[role="alert"]').text()).toContain('could not be checked')
		expect(useLockStore().locked).toBe(true)
		wrapper.unmount()
	})

	it('removes a forgotten PIN only with the Nextcloud password', async () => {
		const wrapper = open()
		await wrapper.find('.cloudink-lock__forgot').trigger('click')
		await wrapper.find('#cloudink-lock-password').setValue('not it')
		vi.mocked(resetLock).mockRejectedValueOnce(refused(403))
		await wrapper.find('form').trigger('submit')
		await flushPromises()
		expect(wrapper.find('[role="alert"]').text()).toContain('not accepted')
		expect(useLockStore().locked).toBe(true)

		vi.mocked(resetLock).mockResolvedValue({ enabled: false, after: 5 })
		await wrapper.find('#cloudink-lock-password').setValue('it')
		await wrapper.find('form').trigger('submit')
		await flushPromises()

		expect(resetLock).toHaveBeenLastCalledWith('anna', 'it')
		expect(useLockStore().locked).toBe(false)
		wrapper.unmount()
	})
})

describe('setting the PIN', () => {
	async function fill(wrapper, values) {
		for (const [id, value] of Object.entries(values)) {
			await wrapper.find(`#cloudink-pin-${id}`).setValue(value)
		}
		await wrapper.find('form').trigger('submit')
		await flushPromises()
	}

	it('checks the form before anything is sent', async () => {
		initial.enabled = false
		const wrapper = mount(LockSettings, { global })

		await fill(wrapper, { new: '12', repeat: '12' })
		expect(wrapper.find('[role="alert"]').text()).toContain('4 to 12 digits')
		await fill(wrapper, { new: '1234', repeat: '1235' })
		expect(wrapper.find('[role="alert"]').text()).toContain('not the same')

		expect(saveLock).not.toHaveBeenCalled()
	})

	it('switches the lock on without locking the page at once', async () => {
		initial.enabled = false
		vi.mocked(saveLock).mockResolvedValue({ enabled: true, after: 5 })
		const wrapper = mount(LockSettings, { global })

		await fill(wrapper, { new: '1234', repeat: '1234' })

		expect(saveLock).toHaveBeenCalledWith({ pin: '1234', after: 5 })
		expect(useLockStore().enabled).toBe(true)
		expect(useLockStore().locked).toBe(false)
	})

	it('needs the current PIN to change or switch off', async () => {
		vi.mocked(removeLock).mockRejectedValue(refused(403, { left: 3 }))
		const wrapper = mount(LockSettings, { global })

		await wrapper.find('.lock__off').trigger('click')
		expect(wrapper.find('[role="alert"]').text()).toContain('Enter the current PIN')
		expect(removeLock).not.toHaveBeenCalled()

		await wrapper.find('#cloudink-pin-current').setValue('0000')
		await wrapper.find('.lock__off').trigger('click')
		await flushPromises()

		expect(wrapper.find('[role="alert"]').text()).toContain('3 attempts left')
		expect(useLockStore().enabled).toBe(true)
	})
})
