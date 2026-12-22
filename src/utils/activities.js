import { t } from '@nextcloud/l10n'

// Names of the activities that are offered at the start; the user's own ones
// carry their name themselves
const DEFAULT_NAMES = {
	sport: () => t('cloudink', 'Sport'),
	friends: () => t('cloudink', 'Friends'),
	family: () => t('cloudink', 'Family'),
	outdoors: () => t('cloudink', 'Outdoors'),
	work: () => t('cloudink', 'Work'),
	reading: () => t('cloudink', 'Reading'),
	creative: () => t('cloudink', 'Creative'),
	rest: () => t('cloudink', 'Rest'),
}

/**
 * @param {{id: string, name?: string}} activity from the settings
 * @return {string} name to show
 */
export function activityName(activity) {
	return activity.name || DEFAULT_NAMES[activity.id]?.() || activity.id
}

/**
 * The activities to offer for a day: all that are in use, and removed ones the
 * day already has.
 *
 * @param {object[]} all activities of the settings
 * @param {string[]} selected ids of the day
 * @return {object[]}
 */
export function offeredActivities(all, selected) {
	return all.filter((a) => !a.hidden || selected.includes(a.id))
}

/**
 * @param {string} prefix one letter telling what the id is for
 * @return {string} a new id the server accepts
 */
export function newId(prefix) {
	return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`
}
