import { t } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import { createRouter, createWebHistory } from 'vue-router'
import CalendarView from './views/CalendarView.vue'
import JournalView from './views/JournalView.vue'
import OneDayView from './views/OneDayView.vue'
import OnThisDayView from './views/OnThisDayView.vue'
import PhotosView from './views/PhotosView.vue'
import PrivacyView from './views/PrivacyView.vue'
import SearchView from './views/SearchView.vue'
import SettingsView from './views/SettingsView.vue'
import StatisticsView from './views/StatisticsView.vue'
import TodayView from './views/TodayView.vue'
import { useSettingsStore } from './stores/settings.js'
import { formatDate, isValidIso, todayIso } from './utils/dates.js'

const routes = [
	{ path: '/', name: 'today', component: TodayView, meta: { title: () => t('cloudink', 'Today') } },
	{
		path: '/day/:date',
		name: 'day',
		component: TodayView,
		meta: { title: (route) => formatDate(route.params.date) },
		beforeEnter: (to) => {
			// Unknown dates and today itself go to the plain start page
			if (!isValidIso(to.params.date) || to.params.date === todayIso()) {
				return { name: 'today' }
			}
			return true
		},
	},
	{ path: '/journal', name: 'journal', component: JournalView, meta: { section: 'journal', title: () => t('cloudink', 'Journal') } },
	{ path: '/calendar', name: 'calendar', component: CalendarView, meta: { section: 'journal', title: () => t('cloudink', 'Calendar') } },
	{ path: '/photos', name: 'photos', component: PhotosView, meta: { section: 'journal', title: () => t('cloudink', 'Photos') } },
	{ path: '/on-this-day', name: 'onThisDay', component: OnThisDayView, meta: { section: 'lookback', title: () => t('cloudink', 'On this day') } },
	{
		path: '/map',
		name: 'map',
		// Loaded on demand: the map library is large and most never open it
		component: () => import('./views/MapView.vue'),
		meta: { section: 'journal', title: () => t('cloudink', 'Map') },
		beforeEnter: () => useSettingsStore().map || { name: 'today' },
	},
	{ path: '/search', name: 'search', component: SearchView, meta: { title: () => t('cloudink', 'Search') } },
	{ path: '/settings', name: 'settings', component: SettingsView, meta: { title: () => t('cloudink', 'Settings') } },
	{ path: '/settings/privacy', name: 'privacy', component: PrivacyView, meta: { title: () => t('cloudink', 'Privacy') } },
	{ path: '/one-day', name: 'oneDay', component: OneDayView, meta: { section: 'lookback', title: () => t('cloudink', 'One day a year') } },
	{
		path: '/statistics',
		name: 'statistics',
		component: StatisticsView,
		meta: { section: 'lookback', title: () => t('cloudink', 'Statistics') },
		// Switched off in the settings: the page is gone as well
		beforeEnter: () => useSettingsStore().statistics || { name: 'today' },
	},
	{ path: '/:pathMatch(.*)*', redirect: { name: 'today' } },
]

/**
 * Base path of the app as the browser opened it. Nextcloud serves the app at
 * /apps/cloudink and at /index.php/apps/cloudink (and below a web root), so a
 * deep link must keep the form it came with.
 *
 * @return {string}
 */
export function historyBase() {
	const path = window.location.pathname
	const marker = '/apps/cloudink'
	const at = path.indexOf(marker)
	return at >= 0 ? path.slice(0, at + marker.length) : generateUrl(marker)
}

export default createRouter({
	history: createWebHistory(historyBase()),
	routes,
})
