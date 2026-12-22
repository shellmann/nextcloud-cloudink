/**
 * Split a text into parts so the searched words can be marked, without ever
 * building HTML from the entry's text.
 *
 * @param {string} text excerpt
 * @param {string[]} words searched words
 * @return {Array<{text: string, hit: boolean}>}
 */
export function splitHighlights(text, words) {
	const pattern = words
		.filter((w) => w !== '')
		// longest first, so "Teetasse" wins over "Tee"
		.sort((a, b) => b.length - a.length)
		.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
		.join('|')
	if (pattern === '') {
		return [{ text, hit: false }]
	}
	// With a capturing group, the matches are the parts at odd positions
	return text
		.split(new RegExp(`(${pattern})`, 'giu'))
		.map((part, i) => ({ text: part, hit: i % 2 === 1 }))
		.filter((part) => part.text !== '')
}
