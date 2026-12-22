import { defineStore } from 'pinia'

// The query stays in memory only (not in the address, where it would end up in
// the server's log), so it is still there when coming back from an entry.
export const useSearchStore = defineStore('search', {
	state: () => ({ query: '' }),
})
