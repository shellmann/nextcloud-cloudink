import { n, t } from '@nextcloud/l10n'

/**
 * @param {number} seconds to wait
 * @return {string} as minutes and seconds, "1:05"
 */
export function clock(seconds) {
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * @param {object} error of a request that was to check the PIN
 * @return {{text: string, wait: number}} what to say, and how many seconds no
 * attempt counts
 */
export function pinError(error) {
	const { status, data } = error.response ?? {}
	if (status === 429 && data?.wait > 0) {
		const minutes = Math.ceil(data.wait / 60)
		return {
			text: n('cloudink', 'Too many wrong PINs. Try again in %n minute.', 'Too many wrong PINs. Try again in %n minutes.', minutes),
			wait: data.wait,
		}
	}
	if (status === 403 && data?.left !== undefined) {
		return {
			text: n('cloudink', 'Wrong PIN. %n attempt left before a pause.', 'Wrong PIN. %n attempts left before a pause.', data.left),
			wait: 0,
		}
	}
	// The session is gone; 412 is a missing token after that
	if (status === 401 || status === 412) {
		return { text: t('cloudink', 'You are signed out of Nextcloud. Reload the page to sign in again.'), wait: 0 }
	}
	return { text: t('cloudink', 'The PIN could not be checked. Nothing is lost; try again in a moment.'), wait: 0 }
}
