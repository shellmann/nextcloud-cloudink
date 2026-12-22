<template>
	<section class="otd" :aria-label="t('cloudink', 'On this day')">
		<h3 v-if="!hideTitle" class="otd__title">
			<History :size="20" />
			{{ t('cloudink', 'On this day') }}
		</h3>
		<p v-if="loading || (searching && days.length === 0)" class="otd__empty">
			{{ t('cloudink', 'Looking back …') }}
		</p>
		<p v-else-if="days.length === 0" class="otd__empty">
			{{ emptyText }}
		</p>
		<ul v-else class="otd__list">
			<li v-for="day in days" :key="day.date" class="otd__card">
				<router-link class="otd__link" :to="{ name: 'day', params: { date: day.date } }">
					<span v-if="day.photos.length" class="otd__cover">
						<img :src="coverUrl(day.photos[0])" alt="" loading="lazy">
						<span class="otd__ago otd__ago--on-photo">{{ agoText(day.date) }}</span>
					</span>
					<span class="otd__body">
						<span class="otd__head">
							<span v-if="!day.photos.length" class="otd__ago">{{ agoText(day.date) }}</span>
							<span class="otd__year">{{ day.date.slice(0, 4) }}</span>
							<span
								v-if="day.entry?.mood"
								class="otd__mood"
								role="img"
								:aria-label="t('cloudink', 'Mood: {mood}', { mood: moodLabel(day.entry.mood) }, { escape: false })"
								:title="moodLabel(day.entry.mood)">
								<component :is="moodIcon(day.entry.mood)" :size="18" />
								<span class="otd__dot" :class="`otd__dot--${day.entry.mood}`" />
								<span class="hidden-visually">{{ moodLabel(day.entry.mood) }}</span>
							</span>
							<span v-if="day.entry?.moodWord" class="otd__word">{{ day.entry.moodWord }}</span>
						</span>
						<span v-if="day.entry?.excerpt" class="otd__excerpt">{{ day.entry.excerpt }}</span>
					</span>
				</router-link>
				<div v-if="day.photos.length > 1" class="otd__photos">
					<a
						v-for="photo in day.photos.slice(1)"
						:key="photo.id"
						:href="photoUrl(photo)"
						target="_blank"
						rel="noopener"
						class="otd__photo">
						<img :src="thumbUrl(photo)" :alt="photo.name" loading="lazy">
					</a>
					<span v-if="day.more" class="otd__more">+{{ day.more }}</span>
				</div>
			</li>
		</ul>
		<p v-if="memoriesFailed" class="otd__problem" role="status">
			{{ t('cloudink', 'Memories did not answer, so earlier photos come from your photo folder.') }}
		</p>
		<!-- Memories can only show today's day of the year -->
		<a v-if="inMemories && date === today" class="otd__memories" :href="memoriesUrl">
			{{ t('cloudink', 'This day in Memories') }}
		</a>
	</section>
</template>

<script>
import { n, t } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import History from 'vue-material-design-icons/History.vue'
import { fetchOnThisDay } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { todayIso, yearsBetween } from '../utils/dates.js'
import { moodByValue } from '../utils/mood.js'
import { earlierPhotos } from '../utils/photos.js'

export default {
	name: 'OnThisDayList',
	components: { History },
	props: {
		date: {
			type: String,
			required: true,
		},

		hideTitle: {
			type: Boolean,
			default: false,
		},
	},

	data() {
		return {
			items: [],
			photoDays: [],
			inMemories: false,
			memoriesFailed: false,
			loading: true,
			searching: true,
		}
	},

	computed: {
		today: () => todayIso(),

		memoriesUrl: () => generateUrl('/apps/memories/thisday'),

		// Days of earlier years with an entry, photos or both, newest first
		days() {
			const days = new Map()
			for (const entry of this.items) {
				days.set(entry.date, { date: entry.date, entry, photos: [], more: 0 })
			}
			for (const { date, photos, more } of this.photoDays) {
				days.set(date, { entry: null, ...days.get(date), date, photos, more })
			}
			return [...days.values()].sort((a, b) => b.date.localeCompare(a.date))
		},

		emptyText() {
			return t('cloudink', 'Nothing from earlier years yet. In a year, today will be waiting here for you.')
		},
	},

	watch: {
		date: {
			immediate: true,
			handler() {
				this.load()
			},
		},
	},

	methods: {
		async load() {
			this.loading = true
			const requested = this.date
			this.photoDays = []
			this.inMemories = false
			this.memoriesFailed = false
			this.searching = true
			this.loadPhotos(requested)
			try {
				const items = await fetchOnThisDay(requested)
				if (requested === this.date) {
					this.items = items
				}
			} catch (e) {
				console.error('Cloudink: could not load on this day', e)
				this.items = []
			} finally {
				this.loading = false
			}
		},

		// Apart from the entries: searching many photos may take longer
		async loadPhotos(requested) {
			try {
				const settings = useSettingsStore()
				const { days, memories, failed } = await earlierPhotos(requested, settings.memories && settings.memoriesAvailable)
				if (requested === this.date) {
					this.photoDays = days
					this.inMemories = memories
					this.memoriesFailed = failed
				}
			} catch (e) {
				console.error('Cloudink: could not load photos', e)
			} finally {
				if (requested === this.date) {
					this.searching = false
				}
			}
		},

		photoUrl(photo) {
			return generateUrl('/f/{id}', { id: photo.id })
		},

		thumbUrl(photo) {
			return generateUrl('/core/preview?fileId={id}&x=256&y=256&a=0', { id: photo.id })
		},

		// Large on the card, in its own proportions and cropped by the page
		coverUrl(photo) {
			return generateUrl('/core/preview?fileId={id}&x=1024&y=1024&a=1', { id: photo.id })
		},

		agoText(date) {
			const years = yearsBetween(date, this.date)
			return n('cloudink', '%n year ago', '%n years ago', years)
		},

		moodIcon(value) {
			return moodByValue(value)?.icon
		},

		moodLabel(value) {
			return moodByValue(value)?.label() ?? ''
		},
	},
}
</script>

<style scoped lang="scss">
.otd__title {
	display: flex;
	align-items: center;
	gap: 8px;
	margin: 0 0 12px;
	font-size: 16px;
	font-weight: 700;
	color: var(--j-question);
}

.otd__empty {
	margin: 0;
	color: var(--j-text-soft);
	font-size: 14px;
	line-height: 1.6;
}

.otd__list {
	display: flex;
	flex-direction: column;
	gap: 10px;
	margin: 0;
	padding: 0;
	list-style: none;
}

.otd__card {
	overflow: hidden;
	border-radius: var(--j-radius);
	background: var(--j-surface);
	color: var(--j-text);
	animation: otd-in 0.35s ease both;
}

.otd__link {
	display: block;
	color: inherit;
	text-decoration: none;

	&:hover .otd__excerpt {
		text-decoration: underline;
		text-decoration-color: var(--j-border);
	}

	// inside the card, so the rounded corners do not cut the ring off
	&:focus-visible {
		outline-offset: -3px;
	}
}

.otd__cover {
	position: relative;
	display: block;

	img {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 10;
		// on a phone or a narrow window the card stays a card
		max-height: 260px;
		object-fit: cover;
	}
}

.otd__ago {
	font-weight: 700;
	color: var(--j-question);
}

.otd__ago--on-photo {
	position: absolute;
	left: 12px;
	bottom: 12px;
	padding: 3px 12px;
	border-radius: 999px;
	background: rgba(0, 0, 0, 0.65);
	color: #fff;
}

.otd__body {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 12px 14px;
}

.otd__head {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
}

.otd__year {
	font-size: 13px;
	color: var(--j-text-faint);
}

.otd__mood {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	color: var(--j-text-soft);
}

.otd__dot {
	width: 8px;
	height: 8px;
	border-radius: 50%;

	@for $i from 1 through 5 {
		&--#{$i} {
			background: var(--j-mood-#{$i}-bg);
		}
	}
}

.otd__word {
	font-size: 13px;
	color: var(--j-text-soft);
}

.otd__excerpt {
	font-family: var(--j-font-text);
	font-size: 15px;
	line-height: 1.6;
}

.otd__photos {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	padding: 0 14px 12px;
}

.otd__photo img {
	display: block;
	width: 52px;
	height: 52px;
	border-radius: 10px;
	object-fit: cover;
}

.otd__more {
	font-size: 13px;
	font-weight: 700;
}

.otd__problem {
	margin: 10px 0 0;
	font-size: 13px;
	color: var(--j-text-soft);
}

.otd__memories {
	display: inline-block;
	margin-top: 10px;
	font-size: 13px;
	text-decoration: underline;
}

@keyframes otd-in {
	from {
		opacity: 0;
		transform: translateY(6px);
	}
}
</style>
