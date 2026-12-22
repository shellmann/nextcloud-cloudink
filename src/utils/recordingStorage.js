/**
 * Where voice notes wait until the server has them: IndexedDB, as they are too
 * large for localStorage. Every call may fail (private windows, full disk); the
 * caller then keeps the recording in memory.
 */

const DB = 'cloudink'
const STORE = 'recordings'

/**
 *
 */
function open() {
	return new Promise((resolve, reject) => {
		const request = window.indexedDB.open(DB, 1)
		request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
		request.onsuccess = () => resolve(request.result)
		request.onerror = () => reject(request.error)
	})
}

/**
 * @param {IDBTransactionMode} mode read or write
 * @param {(store: IDBObjectStore) => IDBRequest} action what to do with the store
 */
async function run(mode, action) {
	const db = await open()
	try {
		return await new Promise((resolve, reject) => {
			const transaction = db.transaction(STORE, mode)
			const request = action(transaction.objectStore(STORE))
			// Written only when the transaction is complete
			transaction.oncomplete = () => resolve(request.result)
			transaction.onerror = () => reject(transaction.error)
			transaction.onabort = () => reject(transaction.error)
		})
	} finally {
		db.close()
	}
}

export const storage = {
	all: () => run('readonly', (store) => store.getAll()),
	get: (id) => run('readonly', (store) => store.get(id)),
	put: (record) => run('readwrite', (store) => store.put(record)),
	remove: (id) => run('readwrite', (store) => store.delete(id)),
}
