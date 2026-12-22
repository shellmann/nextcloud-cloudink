/**
 * The user's lists (activities, writing prompts), which more than one tab or
 * device may change. Mirrors Lists::merge on the server.
 */

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/**
 * What was changed since `base`, applied to the list as it is now. Where both
 * changed the same field, mine wins; a removal gives way to an edit elsewhere.
 *
 * @param {{id: string}[]} base the list the change started from
 * @param {{id: string}[]} now the list as the server has it
 * @param {{id: string}[]} mine the changed list
 * @return {{id: string}[]} in the order of `now`, then what is new
 */
export function mergeList(base, now, mine) {
	const byId = (list) => new Map((list ?? []).map((item) => [item.id, item]))
	const before = byId(base)
	const there = byId(now)
	const own = byId(mine)
	const result = []
	for (const [id, item] of there) {
		const old = before.get(id)
		const changed = own.get(id)
		if (!old) {
			result.push({ ...item, ...changed })
		} else if (!changed) {
			if (!same(item, old)) {
				result.push(item)
			}
		} else {
			const fields = Object.entries(changed).filter(([field, value]) => !same(value, old[field]))
			result.push({ ...item, ...Object.fromEntries(fields) })
		}
	}
	for (const [id, item] of own) {
		// New, or edited here and removed elsewhere
		if (!there.has(id) && !same(item, before.get(id))) {
			result.push(item)
		}
	}
	return result
}
