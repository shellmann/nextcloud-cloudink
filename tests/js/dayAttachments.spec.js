import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DayAttachments from '../../src/components/DayAttachments.vue'
import { useLockStore } from '../../src/stores/lock.js'
import { useRecordingsStore } from '../../src/stores/recordings.js'

vi.mock('@nextcloud/auth', () => ({ getCurrentUser: () => ({ uid: 'anna' }) }))
vi.mock('@nextcloud/dialogs', () => ({ showError: vi.fn(), showWarning: vi.fn() }))
vi.mock('../../src/api.js', () => ({
	addAttachment: vi.fn(async () => []),
	fetchAttachments: vi.fn(async () => []),
	removeAttachment: vi.fn(),
}))
vi.mock('../../src/utils/recordingStorage.js', () => ({
	storage: { all: async () => [], get: async () => true, put: () => new Promise(() => {}), remove: async () => {} },
}))

// Hands the audio over only when the test says so, as a busy browser does
class Recorder extends EventTarget {
	static isTypeSupported = () => true
	static last = null

	constructor() {
		super()
		Recorder.last = this
	}

	start() {}
	stop() {}

	handOver() {
		const data = new Event('dataavailable')
		data.data = new Blob(['x'])
		this.dispatchEvent(data)
		this.dispatchEvent(new Event('stop'))
	}
}

const unloadIsStopped = (wrapper) => {
	const event = { preventDefault: vi.fn() }
	wrapper.vm.onBeforeUnload(event)
	return event.preventDefault.mock.calls.length > 0
}

describe('voice note', () => {
	let wrapper

	beforeEach(async () => {
		setActivePinia(createPinia())
		window.MediaRecorder = Recorder
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: { getUserMedia: async () => ({ getTracks: () => [] }) },
		})
		wrapper = mount(DayAttachments, {
			props: { date: '2026-12-21' },
			global: { mocks: { t: (app, text) => text } },
		})
		await wrapper.vm.record()
		await flushPromises()
	})

	it('is guarded between stopping and saving', () => {
		wrapper.vm.stop(true)
		expect(useRecordingsStore().items).toHaveLength(0)
		expect(unloadIsStopped(wrapper)).toBe(true)

		Recorder.last.handOver()
		expect(useRecordingsStore().closing).toBe(0)
		expect(useRecordingsStore().items).toHaveLength(1)
		expect(unloadIsStopped(wrapper)).toBe(true)
	})

	it('needs no guard once discarded', () => {
		wrapper.vm.stop(false)
		expect(unloadIsStopped(wrapper)).toBe(false)
		Recorder.last.handOver()
		expect(useRecordingsStore().items).toHaveLength(0)
	})

	// The browser asks for permission; the answer comes after something else
	async function answeredAfter(meanwhile) {
		wrapper.vm.stop(false)
		Recorder.last = null
		const track = { stop: vi.fn() }
		let grant
		navigator.mediaDevices.getUserMedia = () => new Promise((resolve) => {
			grant = resolve
		})
		const asking = wrapper.vm.record()
		await meanwhile()
		await flushPromises()
		grant({ getTracks: () => [track] })
		await asking
		return track
	}

	function expectSilence(track) {
		expect(Recorder.last).toBeNull()
		expect(track.stop).toHaveBeenCalled()
		expect(wrapper.vm.recording).toBe(false)
		expect(useRecordingsStore().live).toBe(false)
	}

	it('does not start on a page locked while the browser asked', async () => {
		useLockStore().enabled = true

		expectSilence(await answeredAfter(() => useLockStore().lockAll()))
	})

	it('does not start either when the page was unlocked again before the answer', async () => {
		useLockStore().enabled = true

		expectSilence(await answeredAfter(async () => {
			useLockStore().lockAll()
			await flushPromises()
			useLockStore().locked = false
		}))
	})

	it('does not start after the day was left and come back to', async () => {
		expectSilence(await answeredAfter(async () => {
			await wrapper.setProps({ date: '2026-12-20' })
			await wrapper.setProps({ date: '2026-12-21' })
		}))
	})

	it('is kept when the recorder stops by itself', () => {
		Recorder.last.handOver()
		expect(wrapper.vm.recording).toBe(false)
		expect(useRecordingsStore().items).toHaveLength(1)
	})
})
