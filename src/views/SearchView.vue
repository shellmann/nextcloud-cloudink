<template>
	<div class="search">
		<header class="search__header">
			<h2 class="search__title">
				{{ t('cloudink', 'Search') }}
			</h2>
		</header>

		<div class="search__box">
			<Magnify class="search__icon" :size="20" />
			<input
				ref="input"
				v-model="store.query"
				type="search"
				class="search__input"
				maxlength="100"
				autocomplete="off"
				:aria-label="t('cloudink', 'Search your entries')"
				:placeholder="t('cloudink', 'Search your entries')">
		</div>

		<p class="search__info" aria-live="polite">
			{{ info }}
		</p>

		<ul v-if="results.length" class="search__list">
			<li v-for="item in results" :key="item.date">
				<router-link class="search__card" :to="{ name: 'day', params: { date: item.date } }">
					<span class="search__head">
						<span class="search__date">{{ dateText(item.date) }}</span>
						<span
							v-if="item.mood"
							class="search__mood"
							:class="`search__mood--${item.mood}`"
							role="img"
							:aria-label="t('cloudink', 'Mood: {mood}', { mood: moodLabel(item.mood) }, { escape: false })"
							:title="moodLabel(item.mood)">
							<component :is="moodIcon(item.mood)" :size="18" />
						</span>
						<span v-if="item.moodWord" class="search__word">
							<template v-for="(part, i) in highlight(item.moodWord)" :key="i"><mark v-if="part.hit">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
						</span>
					</span>
					<span v-if="item.excerpt" class="search__excerpt">
						<template v-for="(part, i) in highlight(item.excerpt)" :key="i"><mark v-if="part.hit">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
					</span>
				</router-link>
			</li>
		</ul>

		<p v-if="more" class="search__info">
			{{ t('cloudink', 'Only the newest matches are shown. Add a word to narrow the search.') }}
		</p>
	</div>
</template>

<script>
import { n, t } from '@nextcloud/l10n'
import Magnify from 'vue-material-design-icons/Magnify.vue'
import { searchEntries } from '../api.js'
import { useSearchStore } from '../stores/search.js'
import { formatDate } from '../utils/dates.js'
import { splitHighlights } from '../utils/highlight.js'
import { moodByValue } from '../utils/mood.js'

const DELAY_MS = 300
const MIN_LENGTH = 2

export default {
	name: 'SearchView',
	components: { Magnify },

	data() {
		return {
			results: [],
			words: [],
			more: false,
			// 'idle', 'searching', 'done' or 'error'
			state: 'idle',
			timer: null,
			request: 0,
		}
	},

	computed: {
		store() {
			return useSearchStore()
		},

		info() {
			if (this.state === 'error') {
				return t('cloudink', 'The search did not work. Try again later.')
			}
			if (this.state === 'idle') {
				return t('cloudink', 'Type a word to find the days you wrote about it.')
			}
			if (this.state === 'searching') {
				return t('cloudink', 'Searching …')
			}
			if (this.results.length === 0) {
				return t('cloudink', 'No entry found.')
			}
			return n('cloudink', '%n entry found', '%n entries found', this.results.length)
		},
	},

	watch: {
		'store.query': function() {
			clearTimeout(this.timer)
			this.timer = setTimeout(() => this.search(), DELAY_MS)
		},
	},

	mounted() {
		this.$refs.input.focus()
		this.search()
	},

	beforeUnmount() {
		clearTimeout(this.timer)
	},

	methods: {
		async search() {
			const query = this.store.query.trim()
			const request = ++this.request
			if (query.length < MIN_LENGTH) {
				this.results = []
				this.more = false
				this.state = 'idle'
				return
			}
			this.state = 'searching'
			try {
				const found = await searchEntries(query)
				// An older answer must not replace a newer one
				if (request !== this.request) {
					return
				}
				this.words = found.words
				this.results = found.results
				this.more = found.more
				this.state = 'done'
			} catch (e) {
				if (request === this.request) {
					console.error('Cloudink: search failed', e)
					this.results = []
					this.more = false
					this.state = 'error'
				}
			}
		},

		highlight(text) {
			return splitHighlights(text, this.words)
		},

		dateText(date) {
			return formatDate(date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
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
.search {
	max-width: 760px;
	margin: 0 auto;
	padding: 32px 40px 48px;
}

.search__header {
	// room for the navigation toggle button on narrow screens
	padding-inline-start: 44px;
}

.search__title {
	margin: 0 0 18px;
	font-size: 26px;
	font-weight: 700;
	color: var(--j-text);
}

.search__box {
	position: relative;
}

.search__icon {
	position: absolute;
	inset-inline-start: 16px;
	top: 50%;
	transform: translateY(-50%);
	color: var(--j-text-soft);
	pointer-events: none;
}

.search__box .search__input {
	width: 100%;
	height: 46px;
	margin: 0;
	padding-inline: 46px 16px;
	border: 1px solid var(--j-border);
	border-radius: 999px;
	background: var(--j-surface);
	color: var(--j-text);
	font-size: 16px;

	// one ring only, instead of Nextcloud's own input focus
	&:focus,
	&:focus-visible {
		border-color: var(--j-focus);
		outline: none;
		box-shadow: 0 0 0 1px var(--j-focus);
	}
}

.search__info {
	min-height: 22px;
	margin: 12px 4px;
	font-size: 14px;
	color: var(--j-text-soft);
}

.search__list {
	display: flex;
	flex-direction: column;
	gap: 10px;
	margin: 0;
	padding: 0;
	list-style: none;
}

.search__card {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 14px 18px;
	border-radius: var(--j-radius);
	background: var(--j-surface);
	box-shadow: 0 1px 0 var(--j-border);
	color: var(--j-text);
	text-decoration: none;

	&:hover {
		filter: brightness(0.97);
	}
}

.search__head {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
}

.search__date {
	font-weight: 700;
}

.search__mood {
	display: inline-flex;
	padding: 2px;
	border-radius: 50%;

	@for $i from 1 through 5 {
		&--#{$i} {
			background: var(--j-mood-#{$i}-bg);
			color: var(--j-mood-#{$i}-fg);
		}
	}
}

.search__word {
	font-size: 13px;
	color: var(--j-text-soft);
}

.search__excerpt {
	font-family: var(--j-font-text);
	font-size: 15px;
	line-height: 1.6;
}

mark {
	border-radius: 3px;
	padding: 0 1px;
	background: var(--j-highlight);
	color: var(--j-highlight-text);
}

@container (max-width: 900px) {
	.search {
		padding: 20px 16px 40px;
	}
}
</style>
