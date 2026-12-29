// Where the welcome tour draws: the mark around a place, and the card next to it

/** Between the card and the marked place */
const GAP = 12
/** Between the card and the edge of the window */
const MARGIN = 16
/** Below this width the card goes across the screen */
export const NARROW = 640
/** Room between the mark and what it is around */
const PAD = 6

/**
 * One box around all of them, cut to the window; null when nothing of them shows.
 *
 * @param {Element[]} elements what the step is about
 * @param {{width: number, height: number}} view the window
 */
export function markAround(elements, view) {
	const rects = elements.map((element) => element.getBoundingClientRect())
		.filter((rect) => rect.width > 0 && rect.height > 0)
	if (!rects.length) {
		return null
	}
	const left = Math.max(2, Math.min(...rects.map((rect) => rect.left)) - PAD)
	const top = Math.max(2, Math.min(...rects.map((rect) => rect.top)) - PAD)
	const right = Math.min(view.width - 2, Math.max(...rects.map((rect) => rect.right)) + PAD)
	const bottom = Math.min(view.height - 2, Math.max(...rects.map((rect) => rect.bottom)) + PAD)
	if (right <= left || bottom <= top) {
		return null
	}
	return { top, left, width: right - left, height: bottom - top, right, bottom }
}

/**
 * Below the mark, else above it, else beside it, so that it stays visible.
 * On narrow screens at the top or bottom, whichever has more room.
 *
 * @param {{top: number, left: number, width: number, height: number, right: number, bottom: number}} mark the marked box
 * @param {{width: number, height: number}} card size of the card
 * @param {{width: number, height: number}} view the window
 */
export function placeCard(mark, card, view) {
	const lowest = Math.max(MARGIN, view.height - card.height - MARGIN)
	if (view.width < NARROW) {
		return { top: mark.top > view.height - mark.bottom ? MARGIN : lowest, left: MARGIN }
	}
	const widest = view.width - card.width - MARGIN
	const within = (value, max) => Math.max(MARGIN, Math.min(value, max))
	const centred = within(mark.left + mark.width / 2 - card.width / 2, widest)
	const needed = card.height + GAP + MARGIN
	if (view.height - mark.bottom >= needed) {
		return { top: mark.bottom + GAP, left: centred }
	}
	if (mark.top >= needed) {
		return { top: mark.top - GAP - card.height, left: centred }
	}
	const level = within(mark.top, lowest)
	if (view.width - mark.right >= card.width + GAP + MARGIN) {
		return { top: level, left: mark.right + GAP }
	}
	if (mark.left >= card.width + GAP + MARGIN) {
		return { top: level, left: mark.left - GAP - card.width }
	}
	// The mark fills the window: a corner covers the least of it
	return { top: lowest, left: widest }
}
