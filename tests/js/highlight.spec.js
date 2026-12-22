import { describe, expect, it } from 'vitest'
import { splitHighlights } from '../../src/utils/highlight.js'

describe('splitHighlights', () => {
	it('marks every match, ignoring case', () => {
		expect(splitHighlights('Tea and tea', ['TEA'])).toEqual([
			{ text: 'Tea', hit: true },
			{ text: ' and ', hit: false },
			{ text: 'tea', hit: true },
		])
	})

	it('takes special characters literally', () => {
		expect(splitHighlights('a (b) a.c abc', ['(b)', 'a.c']).filter((p) => p.hit).map((p) => p.text)).toEqual(['(b)', 'a.c'])
	})

	it('leaves the text whole without words', () => {
		expect(splitHighlights('Tea', [])).toEqual([{ text: 'Tea', hit: false }])
	})
})
