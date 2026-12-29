// The server asks the same question in Entry::versionOf and must get the same
// answer, see tests/php/run.php
import { describe, expect, it } from 'vitest'
import { sameEntry } from '../../src/utils/drafts.js'
import cases from '../fixtures/same-entry.json'

describe('whether the server would store the same', () => {
	it.each(cases)('$name', ({ a, b, same }) => {
		expect(sameEntry(a, b)).toBe(same)
		expect(sameEntry(b, a)).toBe(same)
	})
})
