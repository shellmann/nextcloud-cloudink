/**
 * Which tabs of the app are open. Each holds a lock as long as its page lives:
 * the browser releases it when the tab is closed or crashes, and keeps it for a
 * busy or sleeping one, so there is nothing to wait or guess.
 */

const LOCK = 'cloudink:tab:'

/**
 * New with every load of the page: a duplicated tab must not share it, and the
 * drafts of the load before count as left behind.
 */
export const tabId = Math.random().toString(36).slice(2, 10)

/**
 * Show others that this tab is open.
 *
 * @param {string} [id] for tests
 * @param {LockManager} [locks] for tests; browsers have it on https
 */
export function announce(id = tabId, locks = globalThis.navigator?.locks) {
	// Never settles: the lock is held until the page goes away
	locks?.request(LOCK + id, () => new Promise(() => {}))
		?.catch((e) => console.error('Cloudink: could not mark this tab as open', e))
}

/**
 * @param {LockManager} [locks] for tests
 * @return {Promise<?Set<string>>} the open tabs; null when that cannot be told
 */
export async function openTabs(locks = globalThis.navigator?.locks) {
	if (!locks) {
		return null
	}
	try {
		const { held } = await locks.query()
		return new Set(held
			.filter((lock) => lock.name.startsWith(LOCK))
			.map((lock) => lock.name.slice(LOCK.length)))
	} catch (e) {
		console.error('Cloudink: could not ask for the open tabs', e)
		return null
	}
}
