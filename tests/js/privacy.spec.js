import { n, t } from '@nextcloud/l10n'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchPrivacy } from '../../src/api.js'
import LocalDataCard from '../../src/components/LocalDataCard.vue'
import { draftKey, listDrafts, writeDraft } from '../../src/utils/drafts.js'
import { openTabs } from '../../src/utils/tabs.js'
import PrivacyView from '../../src/views/PrivacyView.vue'

const kept = new Map()

vi.mock('@nextcloud/auth', async (original) => ({
	...await original(),
	getCurrentUser: () => ({ uid: 'anna' }),
}))
vi.mock('../../src/api.js', () => ({
	fetchPrivacy: vi.fn(),
	fetchSettings: vi.fn(() => Promise.resolve({ weather: false, map: false })),
	addAttachment: vi.fn(),
}))
vi.mock('../../src/utils/tabs.js', () => ({ tabId: 'me', openTabs: vi.fn(), announce: vi.fn() }))
vi.mock('../../src/utils/recordingStorage.js', () => ({
	storage: {
		all: async () => [...kept.values()],
		get: async (id) => kept.get(id),
		put: async (record) => kept.set(record.id, record),
		remove: async (id) => kept.delete(id),
	},
}))

const global = { mocks: { t, n }, stubs: { 'router-link': RouterLinkStub, LockSettings: true } }

beforeEach(() => {
	setActivePinia(createPinia())
	kept.clear()
	window.localStorage.clear()
	vi.mocked(openTabs).mockReset().mockResolvedValue(new Set(['me']))
	vi.mocked(fetchPrivacy).mockReset()
	vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('the privacy facts', () => {
	const unknown = { disk: 'unknown', database: 'unknown', backups: 'unknown' }

	async function open(protection) {
		vi.mocked(fetchPrivacy).mockResolvedValue(protection)
		const wrapper = mount(PrivacyView, { global })
		await flushPromises()
		return wrapper
	}

	it('says unknown where the administrator has said nothing', async () => {
		const wrapper = await open({ fileEncryption: false, declared: unknown })

		for (const area of ['disk', 'database', 'backups']) {
			expect(wrapper.find(`.privacy__${area} strong`).text()).toBe('Unknown')
			expect(wrapper.find(`.privacy__${area}`).text()).toContain('your administrator has not said')
		}
		expect(wrapper.text()).toContain('not end-to-end encrypted')
	})

	it('marks what the administrator states as not checked', async () => {
		const wrapper = await open({ fileEncryption: true, declared: { ...unknown, disk: 'encrypted', backups: 'not-encrypted' } })

		expect(wrapper.find('.privacy__disk strong').text()).toBe('Encrypted')
		expect(wrapper.find('.privacy__disk').text()).toContain('not checked by Cloudink')
		expect(wrapper.find('.privacy__backups strong').text()).toBe('Not encrypted')
		// Nothing follows from the file encryption for the others
		expect(wrapper.find('.privacy__database strong').text()).toBe('Unknown')
		expect(wrapper.find('.privacy__files').text()).toContain('not about the database')
		expect(wrapper.text()).toContain('not end-to-end encrypted')
	})

	it('says who fetches the previews of links, and whether the server does', async () => {
		const on = await open({ fileEncryption: false, declared: unknown, linkPreviews: true })
		expect(on.find('.privacy__previews strong').text()).toBe('On')
		expect(on.find('.privacy__previews').text()).toContain('Cloudink has no switch for this')

		const off = await open({ fileEncryption: false, declared: unknown, linkPreviews: false })
		expect(off.find('.privacy__previews strong').text()).toBe('Off')

		vi.mocked(fetchPrivacy).mockRejectedValue(new Error('offline'))
		const failed = mount(PrivacyView, { global })
		await flushPromises()
		expect(failed.find('.privacy__previews strong').text()).toBe('Unknown')
	})

	it('can be asked again when it did not load', async () => {
		vi.mocked(fetchPrivacy).mockRejectedValueOnce(new Error('offline'))
		const wrapper = mount(PrivacyView, { global })
		await flushPromises()
		expect(wrapper.find('[role="alert"]').text()).toContain('could not be loaded')

		vi.mocked(fetchPrivacy).mockResolvedValue({ fileEncryption: false, declared: unknown })
		await wrapper.find('.privacy__retry').trigger('click')
		await flushPromises()

		expect(wrapper.find('.privacy__files strong').text()).toBe('Off')
	})
})

describe('removing the data in this browser', () => {
	const mine = draftKey('anna', '2023-01-10', 'me')
	const theirs = draftKey('ben', '2023-01-11', 'me')

	beforeEach(() => {
		writeDraft(mine, { content: 'not saved', base: '' })
		writeDraft(theirs, { content: 'of another account', base: '' })
		kept.set('voice', { id: 'voice', uid: 'anna', date: '2023-01-10', name: 'a.webm', blob: new Blob(['x']) })
		kept.set('other', { id: 'other', uid: 'ben', date: '2023-01-10', name: 'b.webm', blob: new Blob(['x']) })
	})

	async function look() {
		const wrapper = mount(LocalDataCard, { global })
		await wrapper.find('.local__start').trigger('click')
		await flushPromises()
		return wrapper
	}

	it('says what would be lost and removes nothing before it is confirmed', async () => {
		const wrapper = await look()

		expect(wrapper.text()).toContain('will be lost for good')
		expect(wrapper.text()).toContain('1 voice note that is not uploaded')
		await wrapper.find('.local__cancel').trigger('click')

		expect(listDrafts('anna')).toHaveLength(1)
		expect(kept.size).toBe(2)
	})

	it('removes only what belongs to this user', async () => {
		const wrapper = await look()

		await wrapper.find('.local__remove').trigger('click')
		await flushPromises()

		expect(listDrafts('anna')).toHaveLength(0)
		expect(listDrafts('ben')).toHaveLength(1)
		expect([...kept.values()].filter((record) => record.blob).map((record) => record.id)).toEqual(['other'])
		expect(wrapper.find('[role="status"]').text()).toContain('was removed')
	})

	it('leaves no note that tells when a voice note was recorded', async () => {
		kept.set('1700000000000-abc', { id: '1700000000000-abc', uid: 'anna', date: '2023-11-14', name: 'c.webm', blob: new Blob(['x']) })
		// Left from earlier: of a recording long gone, and of one still kept
		window.localStorage.setItem('cloudink:recording:anna:1690000000000-old', 'sent')
		// Another account's, also of a recording long gone
		const his = 'cloudink:recording:ben:1690000000000-his'
		window.localStorage.setItem(his, 'discarded')
		const wrapper = await look()

		await wrapper.find('.local__remove').trigger('click')
		await flushPromises()

		expect(Object.keys(window.localStorage).filter((key) => key.startsWith('cloudink:recording:')))
			.toEqual([his])
		expect(wrapper.find('[role="status"]').text()).toContain('was removed')
	})

	it.each([
		['a note about a recording', 'cloudink:recording:'],
		['the formatting preference', 'cloudink:formatting'],
	])('does not call it removed while %s stays', async (name, stuck) => {
		window.localStorage.setItem('cloudink:formatting', 'on')
		const remove = Storage.prototype.removeItem
		vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function(key) {
			if (key.startsWith(stuck)) {
				throw new Error('cannot delete')
			}
			remove.call(this, key)
		})
		const wrapper = await look()

		await wrapper.find('.local__remove').trigger('click')
		await flushPromises()

		expect(wrapper.find('[role="status"]').text()).toContain('Not everything could be removed')
		vi.restoreAllMocks()
	})

	it('does not call it removed while the browser keeps a trace of a recording', async () => {
		kept.set('sent', { id: 'sent', uid: 'anna', date: '2023-01-10', name: 'd.webm', done: 'sent' })
		const remove = kept.delete.bind(kept)
		vi.spyOn(kept, 'delete').mockImplementation((id) => {
			if (id === 'sent') {
				throw new Error('cannot delete')
			}
			return remove(id)
		})
		const wrapper = await look()

		await wrapper.find('.local__remove').trigger('click')
		await flushPromises()

		expect(wrapper.find('[role="status"]').text()).toContain('Not everything could be removed')
		vi.restoreAllMocks()
	})

	it('needs the word of the user where the browser cannot tell the open tabs', async () => {
		vi.mocked(openTabs).mockResolvedValue(null)
		const wrapper = await look()
		const button = () => wrapper.find('.local__remove')

		expect(wrapper.find('.local__unsure').text()).toContain('cannot tell')
		expect(button().element.disabled).toBe(true)
		await button().trigger('click')
		await flushPromises()
		expect(listDrafts('anna')).toHaveLength(1)

		await wrapper.find('input[type="checkbox"]').setValue(true)
		await button().trigger('click')
		await flushPromises()

		expect(listDrafts('anna')).toHaveLength(0)
	})

	it('refuses while another tab is open, which would keep its data', async () => {
		vi.mocked(openTabs).mockResolvedValue(new Set(['me', 'another']))

		const wrapper = await look()

		expect(wrapper.find('[role="status"]').text()).toContain('Close the other tabs first')
		expect(wrapper.find('.local__remove').exists()).toBe(false)
		expect(listDrafts('anna')).toHaveLength(1)
	})

	it('does not say nothing is there when the browser cannot be read', async () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('blocked')
		})

		const wrapper = await look()

		expect(wrapper.find('[role="status"]').text()).toContain('does not let Cloudink read')
		expect(wrapper.find('.local__ask').exists()).toBe(false)
		vi.restoreAllMocks()
	})
})
