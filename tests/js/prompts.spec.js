import { describe, expect, it } from 'vitest'
import { keptPrompts, mergedPrompts, onlyPrompts, presentPrompts, withoutBareQuestions } from '../../src/utils/prompts.js'
import { appendQuestions } from '../../src/utils/templates.js'

const inserted = appendQuestions('', ['A?'])

describe('onlyPrompts', () => {
	it('is true for the questions as they are inserted', () => {
		expect(onlyPrompts(appendQuestions('', ['A?', 'B?']), ['A?', 'B?'])).toBe(true)
	})

	// What Nextcloud Text wrote back in the browser
	it('knows the ways the editor writes a question back', () => {
		for (const [question, written] of [
			['What was *really* good & why?', '**What was *really* good & why?**\n\n- '],
			['snake_case, [Klammern] <spitz> #1 ~so~?', '**snake_case, [Klammern] <spitz> #1 ~so~?**\n\n- '],
			['1. What counts | today \\ tomorrow: `code`?', '**1. What counts | today \\\\ tomorrow:** `code`**?**\n\n- '],
			['A?', '**A?**\n\n* \n\n<br />\n'],
		]) {
			expect(onlyPrompts(written, [question])).toBe(true)
		}
	})

	it('sees every sign added to or taken from a question', () => {
		for (const changed of ['**A?\\***', '**A?***', '**A?**\\*', '**A?\\_**', '**A?\\`**', '**A?~**', '**A**', '*A?*', '**A**?', '**_A_?**', '## **A?**', '~~**A?**~~', '- **A?**', '\\*', '\\-']) {
			expect(onlyPrompts(`${changed}\n`, ['A?']), changed).toBe(false)
		}
		expect(onlyPrompts('**What was really good?**\n', ['What was *really* good?'])).toBe(false)
		expect(onlyPrompts('**snakecase?**\n', ['snake_case?'])).toBe(false)
	})

	it('keeps a question typed by hand, in bold or not', () => {
		expect(onlyPrompts('**A?**\n', [])).toBe(false)
		expect(onlyPrompts('A?\n', ['A?'])).toBe(false)
		expect(onlyPrompts(`${inserted}\n**A?**\n`, ['A?'])).toBe(false)
	})

	it('is false as soon as something else stands there', () => {
		expect(onlyPrompts('**A?**\n\n- the sun\n', ['A?'])).toBe(false)
		expect(onlyPrompts('**A?** yes\n', ['A?'])).toBe(false)
		expect(onlyPrompts(`Hello\n\n${inserted}`, ['A?'])).toBe(false)
	})
})

describe('keptPrompts', () => {
	it('keeps the note while the question stands there', () => {
		expect(keptPrompts(['A?'], inserted, '**A?**\n\n- answer\n')).toEqual(['A?'])
	})

	it('forgets a question that was removed, so typing it again counts', () => {
		const notes = keptPrompts(['A?'], inserted, '')
		expect(notes).toEqual([])
		expect(onlyPrompts('**A?**\n', keptPrompts(notes, '', '**A?**\n'))).toBe(false)
	})

	it('does not move a note to a second copy typed by hand', () => {
		const twice = `${inserted}\n**A?**\n`
		const notes = keptPrompts(['A?'], inserted, twice)
		expect(keptPrompts(notes, twice, '**A?**\n')).toEqual([])
	})

	it('drops the note of a question that was changed, also when changed back', () => {
		const changed = '**A?\\***\n\n- \n'
		const notes = keptPrompts(['A?'], inserted, changed)
		expect(notes).toEqual([])
		expect(onlyPrompts(inserted, keptPrompts(notes, changed, inserted))).toBe(false)
	})

	it('leaves notes of other questions alone', () => {
		const both = appendQuestions('', ['A?', 'B?'])
		expect(keptPrompts(['A?', 'B?'], both, appendQuestions('', ['B?']))).toEqual(['B?'])
		expect(presentPrompts(['A?', 'B?', 'B?'], appendQuestions('', ['B?']))).toEqual(['B?'])
	})
})

describe('withoutBareQuestions', () => {
	const bare = { content: inserted, mood: null, moodWord: '', activities: [], place: null, prompts: ['A?'], base: '' }

	it('counts a day with only an inserted question as empty', () => {
		expect(withoutBareQuestions(bare)).toEqual({ ...bare, content: '', prompts: [] })
	})

	it('leaves a day without notes as it is, e.g. one saved by an older version', () => {
		const old = { ...bare, prompts: [] }
		expect(withoutBareQuestions(old)).toBe(old)
	})

	it('keeps the question when the day has something else', () => {
		for (const more of [{ mood: 4 }, { moodWord: 'calm' }, { activities: ['sport'] }, { place: { lat: 1, lon: 2 } }]) {
			const entry = { ...bare, ...more }
			expect(withoutBareQuestions(entry)).toBe(entry)
		}
	})
})

describe('mergedPrompts', () => {
	const noted = { content: inserted, prompts: ['A?'] }
	const typed = { content: inserted, prompts: [] }

	it('lets a line count that one of the versions has as its own', () => {
		expect(mergedPrompts(typed, noted, inserted)).toEqual([])
		expect(mergedPrompts(noted, typed, inserted)).toEqual([])
		expect(mergedPrompts(noted, noted, inserted)).toEqual(['A?'])
	})

	it('keeps the note when the other version does not have the line', () => {
		const more = { content: `${inserted}\nmore`, prompts: ['A?'] }
		expect(mergedPrompts(more, { content: '', prompts: [] }, more.content)).toEqual(['A?'])
		expect(mergedPrompts(noted, { content: 'more', prompts: [] }, `${inserted}\n\nmore`)).toEqual(['A?'])
	})
})
