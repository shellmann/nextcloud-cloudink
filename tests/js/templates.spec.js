import { describe, expect, it } from 'vitest'
import { appendQuestions } from '../../src/utils/templates.js'

describe('appendQuestions', () => {
	it('starts an empty entry with the questions', () => {
		expect(appendQuestions('', ['A?', 'B?'])).toBe('**A?**\n\n- \n\n**B?**\n\n- \n')
	})

	it('adds the questions after existing text with one blank line', () => {
		expect(appendQuestions('Hello\n\n\n', ['A?'])).toBe('Hello\n\n**A?**\n\n- \n')
	})
})
