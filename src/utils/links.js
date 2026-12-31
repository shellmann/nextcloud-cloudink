import { getLanguage } from '@nextcloud/l10n'

const REPOSITORY = 'https://github.com/shellmann/nextcloud-cloudink'

// Pages that explain what a name in the app stands for. They are only ever
// opened by a click, nothing is loaded from them.
export const LINKS = {
	// The German original, or the English translation for everyone else
	christaWolf: getLanguage().startsWith('de')
		? 'https://www.suhrkamp.de/buch/christa-wolf-ein-tag-im-jahr-t-9783518460078'
		: 'https://openlibrary.org/isbn/9781933372228',
	calendarStore: 'https://apps.nextcloud.com/apps/calendar',
	movieDbStore: 'https://apps.nextcloud.com/apps/moviedb',
	memoriesStore: 'https://apps.nextcloud.com/apps/memories',
	openMeteo: 'https://open-meteo.com/',
	openStreetMap: 'https://www.openstreetmap.org/about',
	documentation: `${REPOSITORY}/blob/main/${getLanguage().startsWith('de') ? 'README.de.md' : 'README.md'}`,
	source: REPOSITORY,
	changelog: `${REPOSITORY}/blob/main/CHANGELOG.md`,
	issues: `${REPOSITORY}/issues`,
	licence: `${REPOSITORY}/blob/main/LICENSE`,
	appStore: 'https://apps.nextcloud.com/apps/cloudink',
}
