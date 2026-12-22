/**
 * Groups points that would overlap on the screen. A group's centre moves with
 * its members, so the groups depend a little on the order of the points.
 *
 * @param {Array<{x: number, y: number}>} points positions in pixels
 * @param {number} radius points closer than this to a group join it
 * @return {number[][]} the indexes of the points of each group
 */
export function cluster(points, radius) {
	const groups = []
	points.forEach((point, index) => {
		const group = groups.find((g) => Math.hypot(g.x - point.x, g.y - point.y) < radius)
		if (!group) {
			groups.push({ x: point.x, y: point.y, members: [index] })
			return
		}
		group.members.push(index)
		group.x += (point.x - group.x) / group.members.length
		group.y += (point.y - group.y) / group.members.length
	})
	return groups.map((group) => group.members)
}
