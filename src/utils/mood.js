import { t } from '@nextcloud/l10n'
import EmoticonCryOutline from 'vue-material-design-icons/EmoticonCryOutline.vue'
import EmoticonExcitedOutline from 'vue-material-design-icons/EmoticonExcitedOutline.vue'
import EmoticonHappyOutline from 'vue-material-design-icons/EmoticonHappyOutline.vue'
import EmoticonNeutralOutline from 'vue-material-design-icons/EmoticonNeutralOutline.vue'
import EmoticonSadOutline from 'vue-material-design-icons/EmoticonSadOutline.vue'

/**
 * The five mood levels. Colours go from cool to sunny, not red to green:
 * a bad day is "cooler", never marked like an error.
 */
export const MOODS = [
	{ value: 1, icon: EmoticonCryOutline, label: () => t('cloudink', 'Awful') },
	{ value: 2, icon: EmoticonSadOutline, label: () => t('cloudink', 'Rather bad') },
	{ value: 3, icon: EmoticonNeutralOutline, label: () => t('cloudink', 'Okay') },
	{ value: 4, icon: EmoticonHappyOutline, label: () => t('cloudink', 'Good') },
	{ value: 5, icon: EmoticonExcitedOutline, label: () => t('cloudink', 'Very good') },
]

/**
 * @param {number|null} value 1–5
 * @return {object|null}
 */
export function moodByValue(value) {
	return MOODS.find((m) => m.value === value) ?? null
}
