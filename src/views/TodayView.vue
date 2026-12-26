<template>
	<div class="today">
		<div class="today__main">
			<header class="today__header">
				<component :is="greetingIcon" class="today__sun" :size="32" />
				<div class="today__heading">
					<h2 class="today__title">
						{{ title }}
					</h2>
					<div class="today__date">
						{{ subtitle }}
					</div>
				</div>
				<span v-if="isToday && summary.streak >= 2" class="today__streak">
					<span aria-hidden="true">🔥</span>
					{{ n('cloudink', '%n day in a row', '%n days in a row', summary.streak) }}
				</span>
				<button
					type="button"
					class="lb-icon-button today__focus"
					:aria-pressed="focus"
					:aria-label="focusLabel"
					:title="focusLabel"
					@click="setFocus(!focus)">
					<component :is="focus ? 'FullscreenExit' : 'Fullscreen'" :size="22" />
				</button>
			</header>

			<WeekStrip
				class="today__week"
				:date="date"
				:today="today"
				:filled="filled"
				:mood="settings.mood ? mood : null"
				@go="goTo" />

			<p v-if="newDay" class="today__oneday" role="status">
				{{ t('cloudink', 'A new day has begun. You are still writing the entry for {date}.', { date: longDate }) }}
				<button type="button" class="lb-pill" @click="goTo(today)">
					{{ t('cloudink', 'Go to today') }}
				</button>
			</p>

			<div v-if="loadError" class="today__error" role="alert">
				<p>{{ t('cloudink', 'This day could not be loaded. Cloudink keeps trying.') }}</p>
				<div class="today__choices">
					<button type="button" class="lb-pill" @click="load">
						{{ t('cloudink', 'Try again') }}
					</button>
				</div>
			</div>

			<template v-else>
				<div v-if="blocked" class="today__error" role="alert">
					<p>{{ t('cloudink', 'Your text is not saved yet, and this browser cannot keep a copy. If you leave now, it is lost.') }}</p>
					<div class="today__choices">
						<button type="button" class="lb-pill" @click="blocked = null">
							{{ t('cloudink', 'Stay here') }}
						</button>
						<button type="button" class="lb-pill" @click="leaveAnyway">
							{{ t('cloudink', 'Leave and lose the text') }}
						</button>
					</div>
				</div>

				<div
					v-if="conflict"
					ref="conflictBox"
					class="today__error today__conflict"
					role="alert">
					<p>{{ t('cloudink', 'This day was also changed somewhere else, for example on another device. Nothing has been overwritten. Which version do you want to keep?') }}</p>
					<details>
						<summary>{{ t('cloudink', 'Show the other version') }}</summary>
						<p class="today__other">
							{{ otherText }}
						</p>
					</details>
					<div class="today__choices">
						<button type="button" class="lb-pill" @click="keepBoth">
							{{ t('cloudink', 'Keep both') }}
						</button>
						<button type="button" class="lb-pill" @click="keepMine">
							{{ t('cloudink', 'Keep what I see here') }}
						</button>
						<button type="button" class="lb-pill" @click="keepTheirs">
							{{ t('cloudink', 'Keep the other version') }}
						</button>
					</div>
				</div>
				<p v-if="isAnniversary" class="today__oneday">
					<CalendarStar :size="20" />
					{{ t('cloudink', 'This is your day of the year. Take a little more time.') }}
					<router-link :to="{ name: 'oneDay' }">
						{{ t('cloudink', 'All years') }}
					</router-link>
				</p>

				<MoodPicker
					v-if="settings.mood"
					:modelValue="mood"
					:word="moodWord"
					:class="{ today__loading: loading }"
					@update:modelValue="onMood"
					@update:word="onWord" />

				<div class="today__paper" :class="{ today__loading: loading, 'today__paper--saved': justSaved }">
					<div class="today__ask">
						<p class="today__question">
							<span aria-hidden="true">💡</span>
							{{ question }}
						</p>
						<button
							type="button"
							class="lb-pill today__template"
							:disabled="loading || content.includes(question)"
							@click="answer">
							{{ t('cloudink', 'Answer') }}
						</button>
						<button
							type="button"
							class="lb-icon-button today__small"
							:aria-label="t('cloudink', 'Another question')"
							:title="t('cloudink', 'Another question')"
							@click="skipped++">
							<Refresh :size="18" />
						</button>
						<button
							type="button"
							class="lb-pill today__template"
							:aria-expanded="showTemplates"
							@click="showTemplates = !showTemplates">
							{{ t('cloudink', 'Templates') }}
						</button>
					</div>
					<div
						v-if="showTemplates || isAnniversary"
						class="today__templates"
						role="group"
						:aria-label="t('cloudink', 'Writing prompts')">
						<button
							v-for="tpl in visibleTemplates"
							:key="tpl.id"
							type="button"
							class="lb-pill today__template"
							:class="{ 'today__template--oneday': tpl.id === 'one-day' }"
							@click="useTemplate(tpl)">
							{{ tpl.label }}
						</button>
					</div>
					<EntryEditor
						v-if="!loading"
						:key="`${date}:${generation}`"
						ref="editor"
						:modelValue="content"
						:autofocus="isToday"
						:coveredBottom="96"
						@update:modelValue="onContent" />
					<div v-else class="today__placeholder" />
					<!-- Stays at the bottom of the window while the paper goes on below it -->
					<div
						class="today__status"
						:class="{ 'today__status--error': saveState === 'error' || conflict }"
						aria-live="polite">
						<template v-if="conflict">
							<AlertCircleOutline :size="16" />
							{{ t('cloudink', 'Not saved: this day was also changed somewhere else.') }}
							<button type="button" class="lb-pill today__template" @click="showConflict">
								{{ t('cloudink', 'Choose a version') }}
							</button>
						</template>
						<template v-else-if="saveState === 'saving'">
							{{ t('cloudink', 'Saving …') }}
						</template>
						<template v-else-if="saveState === 'error'">
							<AlertCircleOutline :size="16" />
							{{ errorText }}
						</template>
						<template v-else-if="saveState === 'saved'">
							<CheckCircleOutline :size="16" />
							{{ t('cloudink', 'Saved') }}
						</template>
					</div>
				</div>

				<ActivityPicker
					v-if="settings.askActivities"
					:key="`activities:${date}`"
					:modelValue="activities"
					:class="{ today__loading: loading }"
					@update:modelValue="onActivities" />

				<DayPlace
					v-if="settings.places && !loading"
					:key="date"
					:modelValue="place"
					:weather="weather"
					@update:modelValue="onPlace" />

				<DayAttachments v-if="!loading" :date="date" />
			</template>
		</div>

		<aside class="today__aside">
			<DayContext
				v-if="!loading && !loadError"
				:date="date"
				:content="content"
				@insert="insertLine" />
			<OnThisDayList :date="date" />
		</aside>
	</div>
</template>

<script>
import { getCurrentUser } from '@nextcloud/auth'
import { showWarning } from '@nextcloud/dialogs'
import { t } from '@nextcloud/l10n'
import AlertCircleOutline from 'vue-material-design-icons/AlertCircleOutline.vue'
import CalendarStar from 'vue-material-design-icons/CalendarStar.vue'
import CalendarToday from 'vue-material-design-icons/CalendarToday.vue'
import CheckCircleOutline from 'vue-material-design-icons/CheckCircleOutline.vue'
import Fullscreen from 'vue-material-design-icons/Fullscreen.vue'
import FullscreenExit from 'vue-material-design-icons/FullscreenExit.vue'
import Refresh from 'vue-material-design-icons/Refresh.vue'
import WeatherNight from 'vue-material-design-icons/WeatherNight.vue'
import WeatherSunny from 'vue-material-design-icons/WeatherSunny.vue'
import WeatherSunsetUp from 'vue-material-design-icons/WeatherSunsetUp.vue'
import ActivityPicker from '../components/ActivityPicker.vue'
import DayAttachments from '../components/DayAttachments.vue'
import DayContext from '../components/DayContext.vue'
import DayPlace from '../components/DayPlace.vue'
import EntryEditor from '../components/EntryEditor.vue'
import MoodPicker from '../components/MoodPicker.vue'
import OnThisDayList from '../components/OnThisDayList.vue'
import WeekStrip from '../components/WeekStrip.vue'
import { fetchEntry, fetchWeather, saveEntry } from '../api.js'
import { useSettingsStore } from '../stores/settings.js'
import { useSummaryStore } from '../stores/summary.js'
import { formatDate, partOfDay, todayIso } from '../utils/dates.js'
import { claimDraft, combineEntries, draftKey, readDraft, releaseDrafts, removeDraft, resolveDraft, sameEntry, writeDraft } from '../utils/drafts.js'
import { moodByValue } from '../utils/mood.js'
import { keptPrompts, withoutBareQuestions } from '../utils/prompts.js'
import { dailyQuestion } from '../utils/questions.js'
import { openDay } from '../utils/sync.js'
import { tabId } from '../utils/tabs.js'
import { appendLine, appendQuestions, oneDayTemplate, ownTemplates, writingTemplates } from '../utils/templates.js'

const SAVE_DELAY_MS = 800
const RETRY_DELAY_MS = 5000
const CLOCK_MS = 15000
// A day that did not load is asked for again, ever less often
const RELOAD_MS = [3000, 10000, 30000, 60000]
// Left alone this long, an open page moves on to the new day by itself
const IDLE_MS = 5 * 60 * 1000

const OPEN_POPUPS = '.v-popper__popper--shown, .modal-mask, [data-tippy-root], .suggestion-list'

export default {
	name: 'TodayView',
	components: {
		ActivityPicker,
		AlertCircleOutline,
		CalendarStar,
		CalendarToday,
		CheckCircleOutline,
		DayAttachments,
		DayContext,
		DayPlace,
		EntryEditor,
		Fullscreen,
		FullscreenExit,
		MoodPicker,
		OnThisDayList,
		Refresh,
		WeekStrip,
	},

	beforeRouteLeave(to) {
		return this.mayLeave(to)
	},

	beforeRouteUpdate(to) {
		return this.mayLeave(to)
	},

	data() {
		return {
			today: todayIso(),
			content: '',
			mood: null,
			moodWord: '',
			activities: [],
			place: null,
			// Questions the app put into the text, see utils/prompts.js
			prompts: [],
			// Fetched by the server for a day with a position
			weather: null,
			loading: true,
			focus: false,
			loadError: false,
			dirty: false,
			saveState: 'idle',
			justSaved: false,
			saveTimer: null,
			retryTimer: null,
			savePromise: null,
			// Version of the entry the text in the editor is based on
			base: '',
			// What was last sent, to recognise our own write
			lastSent: null,
			// Drafts of closed tabs that this one has copied
			sources: [],
			draftStored: true,
			// The other version, while the user has to choose
			conflict: null,
			// Page to open once the user agrees to lose unsaved text
			blocked: null,
			newDay: false,
			lastInput: 0,
			// Raised to rebuild the editor with other content
			generation: 0,
			// How often another question of the day was asked for
			skipped: 0,
			showTemplates: false,
		}
	},

	computed: {
		settings() {
			return useSettingsStore()
		},

		focusLabel() {
			return this.focus ? t('cloudink', 'Leave focus mode (Esc)') : t('cloudink', 'Focus mode')
		},

		isAnniversary() {
			return this.date.slice(5) === this.settings.anniversary
		},

		templates() {
			const all = [...writingTemplates(), ...ownTemplates(this.settings.templates)]
			return this.isAnniversary ? [oneDayTemplate(), ...all] : all
		},

		summary() {
			return useSummaryStore()
		},

		date() {
			return this.$route.params.date || this.today
		},

		isToday() {
			return this.date === this.today
		},

		question() {
			return dailyQuestion(this.date, this.skipped)
		},

		// On the day of the year its own questions are always offered
		visibleTemplates() {
			return this.showTemplates ? this.templates : this.templates.filter((tpl) => tpl.id === 'one-day')
		},

		// Marked like the server counts it, and like it will once it has the
		// newest text
		filled() {
			if (this.loading) {
				return false
			}
			return !sameEntry(withoutBareQuestions(this.current()), null) || Boolean(this.base && !this.dirty)
		},

		part() {
			return partOfDay(new Date().getHours())
		},

		greetingIcon() {
			if (!this.isToday) {
				return CalendarToday
			}
			return { morning: WeatherSunsetUp, day: WeatherSunny, evening: WeatherNight, night: WeatherNight }[this.part]
		},

		title() {
			if (!this.isToday) {
				return formatDate(this.date, { weekday: 'long', day: 'numeric', month: 'long' })
			}
			return {
				morning: t('cloudink', 'Good morning'),
				day: t('cloudink', 'Hello'),
				evening: t('cloudink', 'Good evening'),
				night: t('cloudink', 'Good night'),
			}[this.part]
		},

		subtitle() {
			return this.isToday ? formatDate(this.date) : formatDate(this.date, { year: 'numeric' })
		},

		uid() {
			return getCurrentUser()?.uid ?? 'anon'
		},

		draftKey() {
			return draftKey(this.uid, this.date, tabId)
		},

		longDate() {
			return formatDate(this.date, { weekday: 'long', day: 'numeric', month: 'long' })
		},

		errorText() {
			return this.draftStored
				? t('cloudink', 'Not saved yet. Your text is kept on this device and will be saved again.')
				: t('cloudink', 'Not saved yet, and this browser cannot keep a copy. Leave this page open until it is saved.')
		},

		otherText() {
			const other = this.conflict
			const feeling = [other?.mood && moodByValue(other.mood).label(), other?.moodWord].filter(Boolean).join(', ')
			const text = [feeling, other?.content].filter(Boolean).join('\n\n')
			return text || t('cloudink', 'The other version has no text.')
		},
	},

	watch: {
		date: {
			immediate: true,
			handler() {
				this.skipped = 0
				this.showTemplates = false
				this.load()
			},
		},
	},

	mounted() {
		window.addEventListener('beforeunload', this.onBeforeUnload)
		window.addEventListener('keydown', this.onKeydown, true)
		window.addEventListener('focus', this.checkDay)
		window.addEventListener('online', this.onOnline)
		document.addEventListener('visibilitychange', this.checkDay)
		this.clock = setInterval(this.checkDay, CLOCK_MS)
		this.summary.refresh()
	},

	beforeUnmount() {
		window.removeEventListener('beforeunload', this.onBeforeUnload)
		window.removeEventListener('keydown', this.onKeydown, true)
		window.removeEventListener('focus', this.checkDay)
		window.removeEventListener('online', this.onOnline)
		document.removeEventListener('visibilitychange', this.checkDay)
		clearInterval(this.clock)
		openDay.date = null
		this.setFocus(false)
		clearTimeout(this.saveTimer)
		clearTimeout(this.retryTimer)
		clearTimeout(this.reloadTimer)
	},

	methods: {
		async load() {
			const requested = this.date
			openDay.date = requested
			clearTimeout(this.saveTimer)
			clearTimeout(this.retryTimer)
			clearTimeout(this.reloadTimer)
			if (requested !== this.failedDate) {
				this.failures = 0
			}
			this.loading = true
			this.loadError = false
			this.dirty = false
			this.saveState = 'idle'
			this.conflict = null
			this.blocked = null
			this.newDay = false
			this.draftStored = true
			this.lastSent = null
			this.sources = []
			this.base = ''
			this.weather = null
			this.apply(null)
			// Take over what a closed tab left for this day
			const claimed = claimDraft(this.uid, requested)
			try {
				const entry = await fetchEntry(requested)
				const left = await claimed
				if (requested !== this.date) {
					return
				}
				this.apply(entry)
				this.base = entry?.version ?? ''
				this.weather = entry?.weather ?? null
				this.openDraft(entry, left)
				this.lookUpWeather(entry)
			} catch (e) {
				console.error('Cloudink: could not load entry', e)
				const left = await claimed
				if (requested === this.date) {
					this.openOffline(left)
					if (this.loadError) {
						this.reloadLater(requested)
					}
				}
			} finally {
				if (requested === this.date) {
					this.loading = false
				}
			}
		},

		// One failed request must not leave the day closed
		reloadLater(date) {
			this.failedDate = date
			const wait = RELOAD_MS[Math.min(this.failures, RELOAD_MS.length - 1)]
			this.failures++
			this.reloadTimer = setTimeout(this.load, wait)
		},

		showConflict() {
			this.$refs.conflictBox?.scrollIntoView({ block: 'start', behavior: 'smooth' })
			this.$refs.conflictBox?.querySelector('button')?.focus({ preventScroll: true })
		},

		apply(entry) {
			this.content = entry?.content ?? ''
			this.mood = entry?.mood ?? null
			this.moodWord = entry?.moodWord ?? ''
			this.activities = entry?.activities ?? []
			this.place = entry?.place ?? null
			this.prompts = entry?.prompts ?? []
		},

		current() {
			const { content, mood, moodWord, activities, place, prompts } = this
			return { content, mood, moodWord, activities: [...activities], place: place && { ...place }, prompts: [...prompts] }
		},

		// A draft left on this device (closed tab, lost connection) is saved
		// again, unless the entry has changed in the meantime
		openDraft(entry, left) {
			// Without room, the copy exists only here
			const draft = readDraft(this.draftKey) ?? left
			this.sources = draft?.from ?? []
			// A field an older draft does not have stays as the entry has it
			const whole = { activities: entry?.activities, place: entry?.place, prompts: entry?.prompts, ...draft }
			switch (resolveDraft(draft, entry)) {
				case 'discard':
					this.discardDraft()
					break
				case 'restore':
					this.apply(whole)
					this.markDirty()
					break
				case 'conflict':
					this.apply(whole)
					this.base = draft.base ?? ''
					this.lastSent = draft.sent ?? null
					this.dirty = true
					this.conflict = entry ?? { content: '', mood: null, moodWord: null, version: '' }
					break
			}
		},

		// Without a connection, write on in the draft; saving checks later
		// whether the entry has changed
		openOffline(left) {
			const draft = readDraft(this.draftKey) ?? left
			this.sources = draft?.from ?? []
			if (!draft) {
				this.loadError = true
				return
			}
			this.apply(draft)
			this.base = draft.base ?? ''
			this.lastSent = draft.sent ?? null
			this.dirty = true
			this.saveState = 'error'
			this.retryTimer = setTimeout(() => this.save(), RETRY_DELAY_MS)
		},

		onOnline() {
			if (this.loadError) {
				this.load()
			} else {
				this.save()
			}
		},

		onContent(value) {
			this.prompts = keptPrompts(this.prompts, this.content, value)
			this.content = value
			this.markDirty()
		},

		onMood(value) {
			this.mood = value
			this.markDirty()
		},

		onWord(value) {
			this.moodWord = value
			this.markDirty()
		},

		async lookUpWeather(entry) {
			// Once per position, also when nothing is found
			const key = entry && `${entry.date}:${entry.place?.lat},${entry.place?.lon}`
			if (!this.settings.weather || entry?.place?.lat === undefined || entry.weather || key === this.weatherAsked) {
				return
			}
			this.weatherAsked = key
			try {
				const weather = await fetchWeather(entry.date)
				if (entry.date === this.date) {
					this.weather = weather
				}
			} catch (e) {
				console.error('Cloudink: no weather', e)
			}
		},

		onPlace(value) {
			if (value?.lat !== this.place?.lat || value?.lon !== this.place?.lon) {
				this.weather = null
				// Also a position asked for before needs its weather again
				this.weatherAsked = null
			}
			this.place = value
			this.markDirty()
		},

		onActivities(value) {
			this.activities = value
			this.markDirty()
		},

		insertLine(line) {
			this.content = appendLine(this.content, line)
			this.markDirty()
			this.$refs.editor?.setContent(this.content)
		},

		answer() {
			this.useTemplate({ questions: [this.question] })
		},

		useTemplate(tpl) {
			this.content = appendQuestions(this.content, tpl.questions)
			this.prompts = [...this.prompts, ...tpl.questions]
			this.markDirty()
			this.$refs.editor?.setContent(this.content)
		},

		markDirty() {
			this.dirty = true
			this.lastInput = Date.now()
			if (this.saveState !== 'error') {
				this.saveState = 'idle'
			}
			clearTimeout(this.saveTimer)
			// Only a question on a day the server does not have: nothing to keep
			if (!this.conflict && !this.base && !this.lastSent && sameEntry(withoutBareQuestions(this.current()), null)) {
				this.dirty = false
				this.saveState = 'idle'
				clearTimeout(this.retryTimer)
				this.discardDraft()
				return
			}
			this.storeDraft()
			if (!this.conflict) {
				this.saveTimer = setTimeout(() => this.save(), SAVE_DELAY_MS)
			}
		},

		storeDraft() {
			this.draftStored = writeDraft(this.draftKey, {
				...this.current(),
				base: this.base,
				sent: this.lastSent,
				at: Date.now(),
				from: this.sources,
			})
		},

		// The server has this text, or the user does not want it
		discardDraft() {
			removeDraft(this.draftKey)
			releaseDrafts(this.sources)
			this.sources = []
		},

		async save() {
			clearTimeout(this.saveTimer)
			clearTimeout(this.retryTimer)
			if (this.conflict) {
				return
			}
			if (this.savePromise) {
				// One save at a time; the newest text follows when this one is done
				await this.savePromise.catch(() => {})
			}
			if (!this.dirty || this.savePromise) {
				await this.savePromise?.catch(() => {})
				return
			}
			const date = this.date
			const key = this.draftKey
			const payload = withoutBareQuestions(this.current())
			const sentBefore = this.lastSent
			const sources = this.sources
			this.lastSent = payload
			this.storeDraft()
			this.dirty = false
			this.saveState = 'saving'
			this.savePromise = saveEntry(date, { ...payload, base: this.base })
			let again = false
			try {
				const saved = await this.savePromise
				// What was sent follows from the drafts copied, so they are done
				releaseDrafts(sources)
				if (this.sources === sources) {
					this.sources = []
				}
				if (date === this.date) {
					this.base = saved?.version ?? ''
					if (sameEntry(withoutBareQuestions(this.current()), payload)) {
						// All on the server, also an older copy is of no use now
						removeDraft(key)
					} else {
						this.storeDraft()
					}
					this.saveState = 'saved'
					this.weather = saved?.weather ?? null
					this.lookUpWeather(saved)
					// Nothing is at risk any more
					this.blocked = null
					this.flashSaved()
				}
				this.summary.refresh()
			} catch (e) {
				console.error('Cloudink: saving failed', e)
				if (date === this.date) {
					this.dirty = true
					again = this.onSaveError(e, sentBefore)
				}
			} finally {
				this.savePromise = null
			}
			if (again) {
				await this.save()
			}
		},

		/**
		 * @param {object} error of the request
		 * @param {object|null} sentBefore what the request before sent
		 * @return {boolean} true to save again at once
		 */
		onSaveError(error, sentBefore) {
			if (error.response?.status !== 409) {
				this.saveState = 'error'
				this.retryTimer = setTimeout(() => this.save(), RETRY_DELAY_MS)
				return false
			}
			const theirs = error.response.data?.entry ?? { content: '', mood: null, moodWord: null, version: '' }
			this.saveState = 'idle'
			if (sentBefore && sameEntry(theirs, sentBefore)) {
				// Our own earlier write; only its answer got lost
				this.base = theirs.version
				return true
			}
			this.conflict = theirs
			this.lastSent = sentBefore
			this.storeDraft()
			return false
		},

		keepMine() {
			this.base = this.conflict.version
			this.conflict = null
			this.markDirty()
			this.save()
		},

		keepTheirs() {
			this.apply(this.conflict)
			this.base = this.conflict.version
			this.conflict = null
			this.lastSent = null
			this.dirty = false
			this.discardDraft()
			this.generation++
		},

		// Values of the other version that only fit into the text
		describeOther({ mood, moodWord, place }) {
			const lines = []
			const feeling = [mood && moodByValue(mood).label(), moodWord].filter(Boolean).join(', ')
			if (feeling) {
				lines.push(t('cloudink', 'Mood in the other version: {value}', { value: feeling }, { escape: false }))
			}
			if (place) {
				const value = place.name || `${place.lat}, ${place.lon}`
				lines.push(t('cloudink', 'Place in the other version: {value}', { value }, { escape: false }))
			}
			return lines.join('\n\n')
		},

		keepBoth() {
			this.apply(combineEntries(this.conflict, this.current(), this.describeOther))
			this.base = this.conflict.version
			this.conflict = null
			this.generation++
			this.markDirty()
			this.save()
		},

		async flush() {
			if (this.dirty || this.savePromise) {
				await this.save()
			}
		},

		// Leaving is safe once the text is on the server or in the draft
		async mayLeave(to) {
			const sameDay = ['today', 'day'].includes(to.name) && (to.params.date || this.today) === this.date
			if (sameDay) {
				return true
			}
			await this.flush()
			if (this.dirty && !this.draftStored) {
				this.blocked = to.fullPath
				return false
			}
			// The status under the editor goes with the page, so say it once more
			if (this.dirty) {
				const date = formatDate(this.date)
				showWarning(this.conflict
					? t('cloudink', 'The entry for {date} was changed somewhere else. Open it to choose a version.', { date })
					: t('cloudink', 'The entry for {date} is not saved yet. It is kept in this browser and sent later.', { date }))
			}
			return true
		},

		leaveAnyway() {
			const target = this.blocked
			clearTimeout(this.saveTimer)
			clearTimeout(this.retryTimer)
			this.dirty = false
			this.conflict = null
			this.blocked = null
			this.$router.push(target)
		},

		// An open page must not go on writing into yesterday
		async checkDay() {
			const now = todayIso()
			if (now === this.today || this.changingDay) {
				return
			}
			this.changingDay = true
			try {
				const onToday = !this.$route.params.date
				if (onToday) {
					// Keep the day that is being written, under its own address
					await this.$router.replace({ name: 'day', params: { date: this.today } })
				}
				this.today = now
				this.summary.refresh()
				if (!onToday) {
					return
				}
				const idle = Date.now() - this.lastInput > IDLE_MS
				if (idle && !this.dirty && !this.savePromise) {
					await this.$router.replace({ name: 'today' })
				} else {
					this.newDay = true
				}
			} finally {
				this.changingDay = false
			}
		},

		flashSaved() {
			this.justSaved = true
			setTimeout(() => {
				this.justSaved = false
			}, 700)
		},

		goTo(date) {
			if (date === this.today) {
				this.$router.push({ name: 'today' })
			} else {
				this.$router.push({ name: 'day', params: { date } })
			}
		},

		// Only the page to write on: no header, navigation or look back
		setFocus(on) {
			this.focus = on
			document.body.classList.toggle('cloudink-focus', on)
		},

		onKeydown(event) {
			// Listens before the editor, which swallows Escape. An open menu or
			// dialog is closed first.
			if (event.key === 'Escape' && this.focus && !document.querySelector(OPEN_POPUPS)) {
				this.setFocus(false)
			}
		},

		onBeforeUnload(event) {
			if (this.dirty || this.savePromise) {
				// Usually the draft keeps it, but warn so nothing feels lost
				event.preventDefault()
			}
		},
	},
}
</script>

<style scoped lang="scss">
.today {
	display: grid;
	grid-template-columns: minmax(0, 1fr) 320px;
	gap: 32px;
	max-width: 1180px;
	margin: 0 auto;
	padding: 32px 40px 48px;
}

.today__header {
	display: flex;
	align-items: center;
	gap: 14px;
	flex-wrap: wrap;
	// room for the navigation toggle button on narrow screens
	padding-inline-start: 44px;
}

// takes the room that is left, so the buttons stay in its line
.today__heading {
	flex: 1;
	// below that the streak moves to the next line instead
	min-width: 180px;
}

.today__sun {
	color: var(--j-text-soft);
}

.today__title {
	margin: 0;
	font-size: 26px;
	font-weight: 700;
	line-height: 1.2;
	color: var(--j-text);
}

.today__date {
	font-size: 14px;
	color: var(--j-text-soft);
}

.today__streak {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin-inline-start: auto;
	padding: 4px 12px;
	border-radius: 999px;
	background: var(--j-surface);
	color: var(--j-text);
	font-size: 13px;
	font-weight: 700;
}

// On a phone the streak gets a line of its own, below the title
@media (max-width: 520px) {
	.today__sun {
		display: none;
	}

	.today__title {
		font-size: 22px;
	}

	.today__streak {
		order: 1;
		margin-inline-start: 0;
	}
}

.today__paper {
	margin-top: 20px;
	padding: 18px 20px 8px;
	border-radius: var(--j-radius);
	background: var(--j-surface);
	box-shadow: 0 1px 0 var(--j-border);
	transition: box-shadow 0.4s ease;

	&--saved {
		box-shadow: 0 0 0 3px var(--j-highlight);
	}
}

.today__ask {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	margin-bottom: 10px;
}

.today__question {
	flex: 1;
	min-width: 200px;
	margin: 0;
	font-weight: 700;
	color: var(--j-question);
}

.cloudink .today__small {
	width: 30px;
	height: 30px;
	min-height: 30px;
}

.today__templates {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	margin-bottom: 10px;
}

.today__template {
	min-height: 30px;
	padding: 2px 12px;
	font-size: 13px;
}

.today__placeholder {
	min-height: 320px;
}

.today__paper:focus-within {
	box-shadow: 0 0 0 2px var(--j-focus);
}

.today__status {
	position: sticky;
	bottom: 0;
	z-index: 5;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	min-height: 28px;
	margin: 0 -20px -8px;
	padding: 4px 20px;
	border-radius: 0 0 var(--j-radius) var(--j-radius);
	background: var(--j-surface);
	font-size: 13px;
	color: var(--j-text-soft);

	&--error {
		background: var(--j-accent-soft);
		color: var(--j-accent-soft-text);
		font-weight: 700;
	}
}

// So that the line being written is not scrolled behind the status
:global(#app-content-vue:has(.today__status)) {
	scroll-padding-bottom: 96px;
}

.today__oneday {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	margin: 0 0 14px;
	padding: 10px 16px;
	border-radius: 14px;
	background: var(--j-highlight);
	color: var(--j-highlight-text);
	font-weight: 700;

	a {
		text-decoration: underline;
	}
}

.cloudink .today__template.today__template--oneday {
	background-color: var(--j-highlight);
	color: var(--j-highlight-text);
	font-weight: 700;
}

.today__error {
	padding: 14px 16px;
	border-radius: 14px;
	background: var(--j-surface-soft);
	color: var(--j-accent-soft-text);
}

.today__conflict summary {
	cursor: pointer;
}

.today__other {
	max-height: 200px;
	overflow: auto;
	white-space: pre-wrap;
	font-family: var(--j-font-text);
	color: var(--j-text);
}

.today__choices {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 10px;
}

.today__error p {
	margin: 0;
}

.cloudink .today__error .lb-pill,
.cloudink .today__status--error .lb-pill {
	background-color: var(--j-surface);
}

.today__error {
	margin-bottom: 14px;
}

.today__loading {
	opacity: 0.6;
}

@container (max-width: 900px) {
	.today {
		grid-template-columns: minmax(0, 1fr);
		padding: 20px 16px 40px;
	}
}

// Focus mode (global: it also hides parts of Nextcloud itself)
:global(body.cloudink-focus #header),
:global(body.cloudink-focus .app-navigation),
:global(body.cloudink-focus .app-navigation-toggle-wrapper),
:global(body.cloudink-focus .today__aside),
:global(body.cloudink-focus .today__week) {
	display: none !important;
}

:global(body.cloudink-focus #content-vue) {
	position: fixed;
	inset: 0;
	width: 100%;
	height: 100%;
	margin: 0;
	border-radius: 0;
}

:global(body.cloudink-focus .today) {
	grid-template-columns: minmax(0, 1fr);
	max-width: 820px;
}
</style>
