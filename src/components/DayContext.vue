<template>
	<section v-if="items.length || taken.photos.length || problems.length" class="context" :aria-label="t('cloudink', 'Also on this day')">
		<h3 class="context__title">
			{{ t('cloudink', 'Also on this day') }}
		</h3>
		<div v-if="taken.photos.length" class="context__item context__photos">
			<span class="context__symbol" aria-hidden="true">📷</span>
			<a
				v-for="photo in taken.photos"
				:key="photo.id"
				:href="photoUrl(photo)"
				target="_blank"
				rel="noopener">
				<img :src="thumbUrl(photo)" :alt="photo.name" loading="lazy">
			</a>
			<span v-if="taken.truncated">{{ t('cloudink', 'and more') }}</span>
			<span v-else-if="taken.more">+{{ taken.more }}</span>
		</div>
		<p
			v-for="problem in problems"
			:key="problem"
			class="context__problem"
			role="status">
			{{ problem }}
		</p>
		<ul class="context__list">
			<li v-for="item in items" :key="item.key" class="context__item">
				<span class="context__symbol" aria-hidden="true">{{ item.symbol }}</span>
				<span class="context__text">
					<a v-if="item.href" :href="item.href">{{ item.text }}</a>
					<template v-else>{{ item.text }}</template>
				</span>
				<button
					type="button"
					class="lb-pill context__add"
					:disabled="content.includes(item.line)"
					:aria-label="t('cloudink', 'Add to entry: {text}', { text: item.text }, { escape: false })"
					@click="$emit('insert', item.line)">
					{{ content.includes(item.line) ? t('cloudink', 'Added') : t('cloudink', 'Add to entry') }}
				</button>
			</li>
		</ul>
	</section>
</template>

<script>
import { t } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import { fetchDay, fetchWatched } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { takenPhotos } from '../utils/photos.js'
import { markdownLine } from '../utils/templates.js'

export default {
	name: 'DayContext',

	props: {
		date: {
			type: String,
			required: true,
		},

		// The entry's text, to see what is already in it
		content: {
			type: String,
			required: true,
		},
	},

	emits: ['insert'],

	data() {
		return { events: [], movies: [], taken: { photos: [], more: 0 }, movieProblem: '' }
	},

	computed: {
		showWatched() {
			const settings = useSettingsStore()
			return settings.movies && settings.movieDbAvailable
		},

		useMemories() {
			const settings = useSettingsStore()
			return settings.memories && settings.memoriesAvailable
		},

		// What is missing, so that it is not taken for "nothing happened"
		problems() {
			const memories = this.taken.failed
				? t('cloudink', 'Memories did not answer, so the photos of this day come from your photo folder.')
				: ''
			return [memories, this.showWatched ? this.movieProblem : ''].filter(Boolean)
		},

		items() {
			const events = this.events.map((e, i) => {
				const text = e.time ? `${e.time} ${e.title}` : e.title
				return { key: `e${i}`, symbol: '📅', text, line: markdownLine('📅', text) }
			})
			const movies = this.movies.map((m) => {
				let text = m.title
				if (m.episodes.length) {
					text += ` (${m.episodes.map((e) => `S${e.season}E${e.episode}`).join(', ')})`
				} else if (m.rating) {
					text += ` (${m.rating}/10)`
				}
				const symbol = m.type === 'series' ? '📺' : '🎬'
				return {
					key: `${m.type}${m.id}`,
					symbol,
					text,
					line: markdownLine(symbol, t('cloudink', 'Watched: {title}', { title: text }, { escape: false })),
					// MovieDB switches to the library the title is in
					href: `${generateUrl('/apps/moviedb/')}#/${m.type === 'series' ? 'tv' : 'movies'}/${m.id}?library=${m.libraryId}`,
				}
			})
			return [...events, ...movies]
		},
	},

	watch: {
		date: {
			immediate: true,
			handler() {
				this.loadEvents()
				this.loadWatched()
				this.loadPhotos()
			},
		},

		// The settings may arrive after the day is open
		showWatched: 'loadWatched',
		useMemories: 'loadPhotos',
	},

	methods: {
		photoUrl(photo) {
			return generateUrl('/f/{id}', { id: photo.id })
		},

		thumbUrl(photo) {
			return generateUrl('/core/preview?fileId={id}&x=256&y=256&a=0', { id: photo.id })
		},

		async loadPhotos() {
			const date = this.date
			this.taken = { photos: [], more: 0 }
			try {
				const taken = await takenPhotos(date, this.useMemories)
				if (date === this.date) {
					this.taken = taken
				}
			} catch (e) {
				console.error('Cloudink: could not load the photos of the day', e)
			}
		},

		async loadEvents() {
			const date = this.date
			this.events = []
			try {
				const data = await fetchDay(date)
				if (date === this.date) {
					this.events = data.events
				}
			} catch (e) {
				// A help for the memory only; writing works without it
				console.error('Cloudink: could not load the day', e)
			}
		},

		async loadWatched() {
			const date = this.date
			this.movies = []
			this.movieProblem = ''
			if (!this.showWatched) {
				return
			}
			try {
				const movies = await fetchWatched(date)
				if (date === this.date) {
					this.movies = movies
				}
			} catch (e) {
				console.error('Cloudink: could not ask MovieDB', e)
				if (date === this.date) {
					this.movieProblem = e.response?.status === 404
						? t('cloudink', 'What you watched is missing: this needs MovieDB 1.16 or newer.')
						: t('cloudink', 'What you watched could not be loaded from MovieDB.')
				}
			}
		},
	},
}
</script>

<style scoped lang="scss">
.context {
	margin-bottom: 20px;
}

.context__title {
	margin: 0 0 8px;
	font-size: 16px;
	font-weight: 700;
	color: var(--j-question);
}

.context__list {
	margin: 0;
	padding: 0;
	list-style: none;
}

.context__item {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-bottom: 6px;
	padding: 8px 12px;
	border-radius: 14px;
	background: var(--j-surface);
	font-size: 14px;
}

.context__text {
	flex: 1;
	min-width: 0;
	overflow-wrap: anywhere;

	a {
		text-decoration: underline;
	}
}

.context__photos {
	flex-wrap: wrap;

	img {
		display: block;
		width: 60px;
		height: 60px;
		border-radius: 10px;
		object-fit: cover;
	}
}

.context__problem {
	margin: 0 0 6px;
	font-size: 13px;
	color: var(--j-text-soft);
}

.context__add {
	min-height: 30px;
	padding: 2px 12px;
	font-size: 13px;
}
</style>
