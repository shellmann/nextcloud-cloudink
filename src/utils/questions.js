import { t } from '@nextcloud/l10n'
import { fromIso } from './dates.js'

/**
 * @return {string[]} questions to start writing with
 */
export function questions() {
	return [
		t('cloudink', 'What made you smile today?'),
		t('cloudink', 'What surprised you today?'),
		t('cloudink', 'Who did you think of today?'),
		t('cloudink', 'What are you proud of?'),
		t('cloudink', 'What did you put off, and why?'),
		t('cloudink', 'Which small thing was beautiful today?'),
		t('cloudink', 'What took a lot of energy?'),
		t('cloudink', 'What gave you energy?'),
		t('cloudink', 'What would you like to remember about today?'),
		t('cloudink', 'What did you try for the first time?'),
		t('cloudink', 'Which conversation stays with you?'),
		t('cloudink', 'What are you looking forward to?'),
		t('cloudink', 'What worries you at the moment?'),
		t('cloudink', 'What can you let go of?'),
		t('cloudink', 'What did you learn today?'),
		t('cloudink', 'Where did you feel at ease?'),
		t('cloudink', 'Whom could you thank, and for what?'),
		t('cloudink', 'What did you do just for yourself?'),
		t('cloudink', 'What did you hear, read or watch that moved you?'),
		t('cloudink', 'What was harder than expected?'),
		t('cloudink', 'What was easier than expected?'),
		t('cloudink', 'What would make tomorrow a good day?'),
		t('cloudink', 'Which decision is waiting for you?'),
		t('cloudink', 'What did you notice outside?'),
		t('cloudink', 'How does your body feel today?'),
		t('cloudink', 'What did you eat that you enjoyed?'),
		t('cloudink', 'Which song or sound belongs to today?'),
		t('cloudink', 'What would you tell yourself from a year ago?'),
		t('cloudink', 'What do you wish for right now?'),
		t('cloudink', 'What should stay just as it is?'),
		t('cloudink', 'What did you help someone with?'),
	]
}

/**
 * The same question all day, another one the next day.
 *
 * @param {string} date 'YYYY-MM-DD'
 * @param {number} [skip] how often another one was asked for
 * @param {string[]} [own] the user's questions, used instead of the app's
 * @return {string}
 */
export function dailyQuestion(date, skip = 0, own = []) {
	const list = own.length ? own : questions()
	const day = Math.round(fromIso(date).getTime() / 86400000)
	return list[(day + skip) % list.length]
}
