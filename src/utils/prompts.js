/**
 * The questions the app put into an entry. They are noted with the entry, so
 * that they alone do not fill a day. The words of a line are never enough to
 * tell: whatever was not noted as inserted was written by the person.
 */

// Nextcloud Text may write an empty line or item in its own ways
const bare = (line) => line.replace(/<br\s*\/?>|&nbsp;/g, ' ').replace(/\\$/, '').trim()

const isEmpty = (line) => line === '' || /^([-*+]|\d+[.)])$/.test(line)

// The only two things the editor changes when it writes a question back: it
// closes the bold around code and it escapes characters. Any other difference,
// be it a single sign, is the person's
/**
 * @param {string} line of an entry
 * @return {string} the line as compared with an inserted question
 */
function written(line) {
	return bare(line)
		.replace(/\*\*(\s*)(`[^`]*`)(\s*)\*\*/g, '$1$2$3')
		.replace(/^(`[^`]*`)(\s*)\*\*/, '**$1$2')
		.replace(/\*\*(\s*)(`[^`]*`)$/, '$1$2**')
		.replace(/\\([!-/:-@[-`{-~])/g, '$1')
}

// The line a noted question stands as
const asked = (question) => written(`**${question}**`)

/**
 * @param {string} content markdown
 * @return {Map<string, number>} how often each line stands there
 */
function lineCounts(content) {
	const count = new Map()
	for (const line of content.split('\n').map((line) => written(line))) {
		count.set(line, (count.get(line) ?? 0) + 1)
	}
	return count
}

/**
 * @param {string[]} prompts noted questions
 * @return {Map<string, number>} how often each line was put there
 */
function noteCounts(prompts) {
	const count = new Map()
	for (const prompt of prompts) {
		count.set(asked(prompt), (count.get(asked(prompt)) ?? 0) + 1)
	}
	return count
}

/**
 * Keep at most as many of each question as `allowed` has lines for it.
 *
 * @param {string[]} prompts noted questions
 * @param {(line: string, noted: number) => number} allowed how many may stay
 * @return {string[]}
 */
function limit(prompts, allowed) {
	const left = new Map([...noteCounts(prompts)].map(([line, n]) => [line, allowed(line, n)]))
	return prompts.filter((prompt) => {
		const line = asked(prompt)
		left.set(line, left.get(line) - 1)
		return left.get(line) >= 0
	})
}

/**
 * After an edit: every question line that disappears, or is changed, takes a
 * note with it, so that the same words typed again count as one's own.
 *
 * @param {string[]} prompts noted questions
 * @param {string} before text before the edit
 * @param {string} after text after it
 * @return {string[]}
 */
export function keptPrompts(prompts, before, after) {
	const was = lineCounts(before)
	const is = lineCounts(after)
	return limit(prompts, (line, noted) => Math.max(0, noted - Math.max(0, (was.get(line) ?? 0) - (is.get(line) ?? 0))))
}

/**
 * @param {string[]} prompts noted questions
 * @param {string} content text
 * @return {string[]} those that have a line in the text
 */
export function presentPrompts(prompts, content) {
	const lines = lineCounts(content)
	return limit(prompts, (line, noted) => Math.min(noted, lines.get(line) ?? 0))
}

/**
 * The notes for two versions put into one text. Where a line may be the
 * person's own in one of them, it counts as their own.
 *
 * @param {{content?: string, prompts?: string[]}} theirs one version
 * @param {{content?: string, prompts?: string[]}} mine the other one
 * @param {string} content the text made of both
 * @return {string[]}
 */
export function mergedPrompts(theirs, mine, content) {
	const whole = [theirs, mine].find((version) => (version.content ?? '') === content)
	if (!whole) {
		// Both texts stand there one after the other
		return presentPrompts([...(theirs.prompts ?? []), ...(mine.prompts ?? [])], content)
	}
	// One text holds the other: what was typed in the smaller one stays typed
	const part = whole === theirs ? mine : theirs
	const lines = lineCounts(part.content ?? '')
	const noted = noteCounts(part.prompts ?? [])
	return limit(presentPrompts(whole.prompts ?? [], content), (line, n) => Math.max(0, n - Math.max(0, (lines.get(line) ?? 0) - (noted.get(line) ?? 0))))
}

/**
 * @param {string} content markdown of an entry
 * @param {string[]} prompts noted questions
 * @return {boolean} true when nothing but those questions, exactly as inserted,
 * and empty list items stands there
 */
export function onlyPrompts(content, prompts) {
	const left = noteCounts(prompts)
	return content.split('\n').every((line) => {
		if (isEmpty(bare(line))) {
			return true
		}
		const key = written(line)
		if (!left.get(key)) {
			return false
		}
		// Each note stands for one line: a second one was typed
		left.set(key, left.get(key) - 1)
		return true
	})
}

/**
 * A question alone does not make a day: with nothing else there, the server is
 * told that the day is empty. The question stays in the editor.
 *
 * @param {object} entry entry, draft or what is to be sent
 * @return {object} the entry as it counts
 */
export function withoutBareQuestions(entry) {
	const more = entry.mood || (entry.moodWord ?? '').trim() || entry.activities?.length || Object.keys(entry.place ?? {}).length
	if (more || !onlyPrompts(entry.content ?? '', entry.prompts ?? [])) {
		return entry
	}
	return { ...entry, content: '', ...(entry.prompts !== undefined && { prompts: [] }) }
}
