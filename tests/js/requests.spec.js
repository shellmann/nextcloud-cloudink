import { inspect } from 'node:util'
import axios from '@nextcloud/axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../src/api.js'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }))

const SECRET = '86420975'

// As axios fails: the request, with what was sent, hangs on the error
function failure(data, ...sent) {
	const config = { sent, headers: { Authorization: SECRET } }
	const response = { status: 409, data, config, request: { sent } }
	return Object.assign(new Error('Request failed with status code 409'), { config, request: { sent }, response })
}

/** Everything the console could show of an error without asking for more */
const shown = (error) => inspect(error, { depth: Infinity }) + JSON.stringify(error)

describe('a failed request', () => {
	let answer

	beforeEach(() => {
		answer = { error: 'no' }
		for (const method of ['get', 'put', 'post', 'delete']) {
			vi.mocked(axios[method]).mockImplementation(async (...sent) => {
				throw failure(answer, ...sent)
			})
		}
	})

	it.each([
		['saving a day', () => api.saveEntry('2023-01-10', { content: SECRET, place: null })],
		['searching', () => api.searchEntries(SECRET)],
		['saving the settings', () => api.saveSettings({ templates: [{ name: SECRET }] })],
		['looking up a place', () => api.searchPlaces(SECRET)],
		['setting the PIN', () => api.saveLock({ pin: SECRET, current: SECRET })],
		['unlocking', () => api.unlockPin(SECRET)],
		['switching the lock off', () => api.removeLock(SECRET)],
		['removing a forgotten PIN', () => api.resetLock('anna', SECRET)],
	])('does not carry what was sent: %s', async (name, request) => {
		const error = await request().catch((e) => e)

		expect(error.message).toContain('409')
		expect(error.response.status).toBe(409)
		expect(shown(error)).not.toContain(SECRET)
	})

	it('gives the app the other version of a conflict without showing its text', async () => {
		answer = { entry: { content: 'Dear diary', version: 'b' } }

		const error = await api.saveEntry('2023-01-10', { content: 'mine' }).catch((e) => e)

		expect(error.response.data.entry).toEqual({ content: 'Dear diary', version: 'b' })
		expect(shown(error)).not.toContain('Dear diary')
	})

	it('has no answer when there was none', async () => {
		vi.mocked(axios.get).mockRejectedValue(new Error('Network Error'))

		const error = await api.fetchEntry('2023-01-10').catch((e) => e)

		expect(error.message).toBe('Network Error')
		expect(error.response).toBeUndefined()
	})
})
