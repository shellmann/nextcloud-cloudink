<template>
	<div class="privacy">
		<header class="privacy__header">
			<h2 class="privacy__title">
				{{ t('cloudink', 'Privacy') }}
			</h2>
			<router-link class="privacy__back" :to="{ name: 'settings' }">
				{{ t('cloudink', 'Back to the settings') }}
			</router-link>
		</header>

		<section class="privacy__card" data-tour="e2e">
			<h3>{{ t('cloudink', 'Who can read your journal') }}</h3>
			<p class="privacy__e2e">
				<strong>{{ t('cloudink', 'Your entries are not end-to-end encrypted.') }}</strong>
				{{ t('cloudink', 'Your Nextcloud server can read them, and so can whoever administers it: text, mood, activities, place and weather in its database, photos and voice notes as files.') }}
			</p>
		</section>

		<section class="privacy__card">
			<h3>{{ t('cloudink', 'Encryption on the server') }}</h3>
			<p v-if="failed" role="alert">
				{{ t('cloudink', 'This could not be loaded.') }}
				<button type="button" class="lb-pill privacy__retry" @click="load">
					{{ t('cloudink', 'Try again') }}
				</button>
			</p>
			<p v-else-if="!protection">
				{{ t('cloudink', 'Loading …') }}
			</p>
			<template v-else>
				<dl class="privacy__list">
					<div class="privacy__item privacy__files">
						<dt>{{ t('cloudink', 'Nextcloud file encryption') }}</dt>
						<dd>
							<strong>{{ protection.fileEncryption ? t('cloudink', 'On') : t('cloudink', 'Off') }}</strong>
							<span class="privacy__note">{{ t('cloudink', 'Asked from Nextcloud. It is about files, not about the database where your entries are, and it may not cover every file, such as those stored before it was switched on.') }}</span>
						</dd>
					</div>
					<div
						v-for="area in areas"
						:key="area.id"
						class="privacy__item"
						:class="`privacy__${area.id}`">
						<dt>{{ area.name }}</dt>
						<dd>
							<strong>{{ area.value }}</strong>
							<span class="privacy__note">{{ area.note }}</span>
						</dd>
					</div>
				</dl>
			</template>
		</section>

		<section class="privacy__card">
			<h3>{{ t('cloudink', 'In this browser') }}</h3>
			<p>{{ t('cloudink', 'Text that is not saved yet and voice notes that are not uploaded yet are kept in this browser. Cloudink does not encrypt them there.') }}</p>
			<p>
				<strong>{{ t('cloudink', 'Signing out of Nextcloud normally removes them, also what was not saved yet.') }}</strong>
				{{ t('cloudink', 'A closed tab or an expired session does not.') }}
			</p>
			<LocalDataCard />
		</section>

		<section class="privacy__card">
			<h3>{{ t('cloudink', 'Other services') }}</h3>
			<p>{{ t('cloudink', 'Weather, map and place search are asked only when you have switched them on in the settings.') }}</p>
			<dl class="privacy__list">
				<div
					v-for="service in external"
					:key="service.id"
					class="privacy__item"
					:class="`privacy__${service.id}`">
					<dt>{{ service.name }}</dt>
					<dd>
						<strong>{{ switched(service.on) }}</strong>
						<span class="privacy__note">{{ service.sends }}</span>
					</dd>
				</div>
			</dl>
		</section>

		<section class="privacy__card">
			<h3>{{ t('cloudink', 'PIN lock') }}</h3>
			<LockSettings />
		</section>
	</div>
</template>

<script>
import { t } from '@nextcloud/l10n'
import LocalDataCard from '../components/LocalDataCard.vue'
import LockSettings from '../components/LockSettings.vue'
import { fetchPrivacy } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { services } from '../utils/services.js'

export default {
	name: 'PrivacyView',
	components: { LocalDataCard, LockSettings },

	data() {
		return { protection: null, failed: false }
	},

	computed: {
		// What the administrator says; nothing of it is looked at by Cloudink
		areas() {
			const names = {
				disk: t('cloudink', 'Disk'),
				database: t('cloudink', 'Database'),
				backups: t('cloudink', 'Backups'),
			}
			const values = {
				encrypted: t('cloudink', 'Encrypted'),
				'not-encrypted': t('cloudink', 'Not encrypted'),
			}
			return Object.entries(names).map(([id, name]) => {
				const value = values[this.protection?.declared?.[id]]
				return {
					id,
					name,
					value: value ?? t('cloudink', 'Unknown'),
					note: value
						? t('cloudink', 'Stated by your administrator, not checked by Cloudink.')
						: t('cloudink', 'Cloudink cannot find this out, and your administrator has not said.'),
				}
			})
		},

		external() {
			const settings = useSettingsStore()
			const { tileService, searchService } = services()
			return [
				{
					id: 'weather',
					name: t('cloudink', 'Weather: {service}', { service: 'open-meteo.com' }, { escape: false }),
					on: settings.weather,
					sends: t('cloudink', 'Your Nextcloud sends the position, rounded to about a kilometer, and the date.'),
				},
				{
					id: 'tiles',
					name: t('cloudink', 'Map pictures: {service}', { service: tileService }, { escape: false }),
					on: settings.map,
					sends: t('cloudink', 'Your browser loads them. The service learns your device\'s address, the address of this Nextcloud and which part of the map you look at.'),
				},
				{
					id: 'search',
					name: t('cloudink', 'Place search: {service}', { service: searchService }, { escape: false }),
					on: settings.map,
					sends: t('cloudink', 'Your Nextcloud sends the names you search for, and positions rounded to about a hundred meters.'),
				},
				{
					id: 'previews',
					name: t('cloudink', 'Link previews: the linked sites'),
					on: this.protection?.linkPreviews,
					sends: t('cloudink', 'For a preview of a link on a line of its own, and when you click a link in the editor, your Nextcloud fetches the linked page, so that site learns about your server and the link. Cloudink has no switch for this; your administrator can turn it off for the whole server.'),
				},
			]
		},
	},

	created() {
		// Another device may have switched something on or off
		useSettingsStore().refresh()
		this.load()
	},

	methods: {
		// Not known until the server has answered
		switched(on) {
			if (on === undefined) {
				return t('cloudink', 'Unknown')
			}
			return on ? t('cloudink', 'On') : t('cloudink', 'Off')
		},

		async load() {
			this.failed = false
			try {
				this.protection = await fetchPrivacy()
			} catch (e) {
				console.error('Cloudink: could not load the privacy facts', e)
				this.failed = true
			}
		},
	},
}
</script>

<style scoped lang="scss">
.privacy {
	max-width: 760px;
	margin: 0 auto;
	padding: 32px 40px 48px;
}

.privacy__header {
	// room for the navigation toggle button on narrow screens
	padding-inline-start: 44px;
	margin-bottom: 18px;
}

.privacy__title {
	margin: 0;
	font-size: 26px;
	font-weight: 700;
	color: var(--j-text);
}

.privacy__back {
	text-decoration: underline;
	text-underline-offset: 2px;
}

.privacy__card {
	margin-bottom: 14px;
	padding: 16px 20px;
	border-radius: var(--j-radius);
	background: var(--j-surface);
	box-shadow: 0 1px 0 var(--j-border);

	h3 {
		margin: 0 0 8px;
		font-size: 16px;
		font-weight: 700;
		color: var(--j-question);
	}

	p {
		margin: 0 0 8px;
	}
}

.privacy__list {
	margin: 0;
}

.privacy__item {
	display: flex;
	flex-wrap: wrap;
	gap: 2px 16px;
	padding: 8px 0;
	border-top: 1px solid var(--j-border);

	// Nextcloud sets terms right-aligned and without line breaks
	dt {
		width: 200px;
		padding: 0;
		text-align: start;
		white-space: normal;
		font-weight: 700;
	}

	dd {
		flex: 1;
		min-width: 220px;
		margin: 0;
		padding: 0;
	}
}

.privacy__note {
	display: block;
	font-size: 13px;
	color: var(--j-text-soft);
}

@container (max-width: 900px) {
	.privacy {
		padding: 16px 16px 40px;
	}
}
</style>
