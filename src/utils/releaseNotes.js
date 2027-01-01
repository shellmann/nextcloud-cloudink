import { t } from '@nextcloud/l10n'

/**
 * What the "What's new" dialog shows. Two to four things somebody notices, in
 * plain words; the CHANGELOG has the rest. A patch release needs an entry only
 * when somebody notices the fix. The version is the one the release gets in
 * appinfo/info.xml: until then the notes are not shown.
 *
 * @return {Array<{version: string, items: string[]}>} newest first
 */
export function releaseNotes() {
	return [
		{
			version: '0.3.0',
			items: [
				t('cloudink', 'The built-in templates can be edited, removed and brought back, in Settings under “Templates”.'),
				t('cloudink', 'You can replace the questions of the day with your own, in Settings under “Question of the day”.'),
			],
		},
	]
}

/**
 * @param {string} a version like "0.3.0"
 * @param {string} b another one
 * @return {number} below 0 when a is older, 0 when equal, above 0 when newer
 */
export function compareVersions(a, b) {
	const [one, two] = [a, b].map((version) => version.split('.').map(Number))
	const at = one.findIndex((part, i) => part !== two[i])
	return at === -1 ? 0 : one[at] - two[at]
}

/**
 * @param {string} lastSeen version somebody read the notes of
 * @param {string} current installed version
 * @param {Array<{version: string, items: string[]}>} [notes] all notes
 * @return {Array<{version: string, items: string[]}>} those in between, also
 * of versions that were skipped
 */
export function unseenNotes(lastSeen, current, notes = releaseNotes()) {
	if (!lastSeen || !current) {
		return []
	}
	return notes.filter(({ version }) => compareVersions(version, lastSeen) > 0 && compareVersions(version, current) <= 0)
}
