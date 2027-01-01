import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WhatsNewDialog from '../../src/components/WhatsNewDialog.vue'
import { markWhatsNewSeen } from '../../src/api.js'
import { useWhatsNewStore } from '../../src/stores/whatsNew.js'
import { compareVersions, releaseNotes, unseenNotes } from '../../src/utils/releaseNotes.js'

vi.mock('../../src/api.js', () => ({ markWhatsNewSeen: vi.fn() }))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({ current: '0.3.0', lastSeen: '0.2.0' }) }))

const note = (version) => ({ version, items: ['x'] })
const versions = (notes) => notes.map((n) => n.version)

describe('release notes', () => {
	const notes = ['0.4.0', '0.3.1', '0.3.0'].map(note)

	it('are those of the versions not read yet, up to the installed one', () => {
		expect(versions(unseenNotes('0.2.0', '0.3.1', notes))).toEqual(['0.3.1', '0.3.0'])
		expect(versions(unseenNotes('0.3.1', '0.3.1', notes))).toEqual([])
		expect(versions(unseenNotes('', '0.3.1', notes))).toEqual([])
		expect(compareVersions('0.10.0', '0.9.1')).toBeGreaterThan(0)
	})

	it('are newest first, and there for the release that is installed', () => {
		const all = versions(releaseNotes())
		expect(all).toEqual([...all].sort((a, b) => compareVersions(b, a)))
		// A new minor version without notes would update without a word
		const info = readFileSync('appinfo/info.xml', 'utf8').match(/<version>(\d+\.\d+)\./)[1]
		expect(compareVersions(all[0].replace(/\.\d+$/, ''), info)).toBeGreaterThanOrEqual(0)
	})
})

describe('the dialog', () => {
	beforeEach(() => setActivePinia(createPinia()))

	it('waits for another visit while Nextcloud welcomes', () => {
		// Not run here: the address only has to be in the page
		const script = document.createElement('script')
		script.type = 'text/plain'
		script.setAttribute('src', '/apps/firstrunwizard/js/firstrunwizard-activate.mjs?v=1')
		document.head.append(script)
		try {
			const store = useWhatsNewStore()
			expect(store.notes).toEqual([])
			expect(markWhatsNewSeen).not.toHaveBeenCalled()
		} finally {
			script.remove()
		}
	})

	it('names what is new, and once closed does not come back', async () => {
		const store = useWhatsNewStore()
		expect(versions(store.notes)).toEqual(['0.3.0'])
		const t = (app, text, values = {}) => text.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all)
		const dialog = mount(WhatsNewDialog, {
			attachTo: document.body,
			global: {
				mocks: { t },
				stubs: { NcDialog: { template: '<div role="dialog"><slot /><slot name="actions" /></div>' }, NcButton: { template: '<button><slot /></button>' } },
			},
		})
		// The dialog focuses its first link: passed on, so that Enter closes it.
		// Who goes to the link afterwards stays there
		const link = dialog.find('a').element
		link.focus()
		expect(document.activeElement).toBe(dialog.find('button').element)
		link.focus()
		expect(document.activeElement).toBe(link)
		expect(dialog.text()).toContain('Version 0.3.0')
		expect(dialog.find('a[href="https://apps.nextcloud.com/apps/cloudink"]').text()).toContain('Rate it')

		await dialog.find('button').trigger('click')
		expect(store.notes).toEqual([])
		expect(markWhatsNewSeen).toHaveBeenCalledWith('0.3.0')
		dialog.unmount()
	})
})
