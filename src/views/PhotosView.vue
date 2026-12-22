<template>
	<div class="photos">
		<header class="photos__header">
			<h2 class="photos__title hidden-visually">
				{{ t('cloudink', 'Photos') }}
			</h2>
		</header>

		<p v-if="state === 'done' && days.length === 0 && !next" class="photos__note">
			{{ t('cloudink', 'No photos yet. Add one on the Today page, or choose your photo folder in Settings.') }}
		</p>

		<p v-if="memoriesFailed" class="photos__note" role="status">
			{{ t('cloudink', 'Memories did not answer, so photos come from your photo folder.') }}
		</p>

		<section v-for="month in months" :key="month.month">
			<h3 class="photos__month">
				{{ month.title }}
			</h3>
			<ul class="photos__grid">
				<template v-for="day in month.days" :key="day.date">
					<li v-for="photo in day.photos" :key="photo.id">
						<button
							type="button"
							class="photos__tile"
							aria-haspopup="dialog"
							:data-photo="photo.id"
							:aria-label="label(day, photo)"
							@click="shown = photo.id">
							<img :src="thumb(photo.id)" alt="" loading="lazy">
							<span class="photos__day" aria-hidden="true">{{ shortDate(day.date) }}</span>
						</button>
					</li>
					<li v-if="day.more" :key="`${day.date}:more`">
						<button
							type="button"
							class="photos__tile photos__more"
							:disabled="expanding === day.date"
							:aria-label="moreLabel(day)"
							@click="expand(day)">
							+{{ day.more }}
							<span class="photos__day" aria-hidden="true">{{ shortDate(day.date) }}</span>
						</button>
					</li>
					<li v-if="day.truncated" :key="`${day.date}:rest`" class="photos__tile photos__more">
						{{ t('cloudink', 'and more') }}
					</li>
				</template>
			</ul>
		</section>

		<p v-if="expandFailed" class="photos__note" role="alert">
			{{ t('cloudink', 'The photos could not be loaded.') }}
		</p>

		<NcModal
			v-if="open"
			size="large"
			:name="openTitle"
			:hasPrevious="openIndex > 0"
			:hasNext="openIndex < all.length - 1"
			@previous="step(-1)"
			@next="step(1)"
			@close="shown = null">
			<figure class="photos__view">
				<img :key="open.id" :src="large(open.id)" :alt="open.name">
				<figcaption class="photos__caption">
					<NcButton variant="primary" @click="toDay(open.date)">
						{{ t('cloudink', 'Open the day') }}
					</NcButton>
				</figcaption>
			</figure>
		</NcModal>

		<p v-if="state === 'loading'" class="photos__note" role="status">
			{{ t('cloudink', 'Loading …') }}
		</p>
		<p v-else-if="state === 'error'" class="photos__note" role="alert">
			{{ t('cloudink', 'The photos could not be loaded.') }}
			<button type="button" class="lb-pill" @click="load">
				{{ t('cloudink', 'Try again') }}
			</button>
		</p>
		<p v-else-if="next" class="photos__note">
			<button type="button" class="lb-pill" @click="load">
				{{ t('cloudink', 'Show older photos') }}
			</button>
		</p>
	</div>
</template>

<script>
import { n } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcModal from '@nextcloud/vue/components/NcModal'
import { useSettingsStore } from '../stores/settings.js'
import { formatDate } from '../utils/dates.js'
import { byMonth, previewUrl } from '../utils/journal.js'
import { allPhotos, journalPages } from '../utils/photos.js'

/** A click should bring at least a screenful */
const AT_LEAST = 24
const PAGE_DAYS = 62

export default {
	name: 'PhotosView',
	components: { NcButton, NcModal },

	data() {
		return {
			days: [],
			next: null,
			// 'loading', 'done' or 'error'
			state: 'loading',
			memoriesFailed: false,
			// Id of the photo in the preview
			shown: null,
			// The day whose other photos are being fetched
			expanding: null,
			expandFailed: false,
		}
	},

	computed: {
		months() {
			return byMonth(this.days)
		},

		// All photos in the order of the page, for going back and forth
		all() {
			return this.days.flatMap((day) => day.photos.map((photo) => ({ ...photo, date: day.date })))
		},

		openIndex() {
			return this.all.findIndex((photo) => photo.id === this.shown)
		},

		open() {
			return this.all[this.openIndex] ?? null
		},

		openTitle() {
			return formatDate(this.open.date)
		},
	},

	created() {
		const settings = useSettingsStore()
		this.useMemories = settings.memories && settings.memoriesAvailable
		this.fetchPage = journalPages(this.useMemories)
		this.load()
	},

	beforeUnmount() {
		this.gone = true
	},

	methods: {
		// Days without photos are left out, so a page may bring none
		async load() {
			this.state = 'loading'
			try {
				let found = 0
				do {
					const page = await this.fetchPage({ before: this.next ?? '', limit: PAGE_DAYS })
					this.memoriesFailed ||= Boolean(page.failed)
					const withPhotos = page.days.filter((day) => day.photos.length)
					found += withPhotos.reduce((sum, day) => sum + day.photos.length, 0)
					this.days.push(...withPhotos)
					this.next = page.next
				} while (this.next && found < AT_LEAST && !this.gone)
				this.state = 'done'
			} catch (e) {
				console.error('Cloudink: could not load the photos', e)
				this.state = 'error'
			}
		},

		async expand(day) {
			this.expanding = day.date
			this.expandFailed = false
			const before = day.photos.length
			try {
				const { photos, truncated } = await allPhotos(day.date, day.photos, this.useMemories)
				Object.assign(day, { photos, truncated, more: 0 })
				// The "+N" tile is gone: go on with the first photo it brought
				await this.$nextTick()
				this.$el.querySelector(`[data-photo="${photos[before]?.id}"]`)?.focus()
			} catch (e) {
				console.error('Cloudink: could not load the other photos', e)
				this.expandFailed = true
			} finally {
				this.expanding = null
			}
		},

		step(by) {
			this.shown = this.all[this.openIndex + by]?.id ?? this.shown
		},

		toDay(date) {
			this.shown = null
			this.$router.push({ name: 'day', params: { date } })
		},

		thumb(id) {
			return previewUrl(id, 320)
		},

		// The whole picture, not cut to a square
		large(id) {
			return generateUrl('/core/preview?fileId={id}&x=1600&y=1600&a=1', { id })
		},

		moreLabel(day) {
			return n('cloudink', 'Show %n more photo of {date}', 'Show %n more photos of {date}', day.more, { date: formatDate(day.date) }, { escape: false })
		},

		shortDate(date) {
			return formatDate(date, { day: 'numeric', month: 'short' })
		},

		label(day, photo) {
			return `${formatDate(day.date)}, ${photo.name}`
		},
	},
}
</script>

<style scoped lang="scss">
.photos {
	max-width: 960px;
	margin: 0 auto;
	padding: 18px 24px 48px;
}

.photos__month {
	margin: 18px 0 10px;
	font-size: 18px;
	font-weight: 700;
	color: var(--j-text);
}

.photos__grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
	gap: 4px;
	margin: 0;
	padding: 0;
	overflow: hidden;
	border-radius: var(--j-radius);
	list-style: none;
}

.photos__more {
	display: flex !important;
	align-items: center;
	justify-content: center;
	color: var(--j-text);
	font-size: 20px;
	font-weight: 700;
}

.photos__view {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12px;
	margin: 0;
	// Room beside the picture for the arrows of the dialog
	padding: 0 40px 16px;

	img {
		max-width: 100%;
		max-height: 70vh;
		object-fit: contain;
	}
}

// The dialog's arrows are white, but on a phone it is a light sheet: a photo
// is looked at on a dark ground
:global(.modal-mask:has(.photos__view) .modal-container) {
	--color-main-background: #16161a;
	--color-main-text: #fff;
	--color-background-hover: #33333a;
}

// Nextcloud styles buttons; a tile is only its picture
.cloudink .photos__tile {
	width: 100%;
	height: auto;
	margin: 0;
	padding: 0;
	border: none;
	border-radius: 0;
	box-shadow: none;
}

.cloudink button.photos__tile {
	cursor: pointer;

	&:focus-visible {
		outline: 3px solid var(--j-focus);
		outline-offset: -3px;
	}
}

.photos__tile {
	position: relative;
	display: block;
	aspect-ratio: 1;
	background: var(--j-surface-soft);

	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
}

.photos__day {
	position: absolute;
	left: 6px;
	bottom: 6px;
	padding: 1px 8px;
	border-radius: 999px;
	background: rgba(0, 0, 0, 0.6);
	color: #fff;
	font-size: 12px;
	font-weight: 700;
}

.photos__note {
	margin-top: 18px;
	text-align: center;
	color: var(--j-text-soft);
}

@media (max-width: 520px) {
	.photos {
		padding-inline: 8px;
	}

	.photos__grid {
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 2px;
	}
}
</style>
