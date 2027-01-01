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
				:filled="day.filled"
				:mood="settings.mood ? day.mood : null"
				@go="goTo" />

			<p v-if="newDay" class="today__oneday" role="status">
				{{ t('cloudink', 'A new day has begun. You are still writing the entry for {date}.', { date: longDate }) }}
				<button type="button" class="lb-pill" @click="goTo(today)">
					{{ t('cloudink', 'Go to today') }}
				</button>
			</p>

			<div v-if="day.loadError" class="today__error" role="alert">
				<p>{{ t('cloudink', 'This day could not be loaded. Cloudink keeps trying.') }}</p>
				<div class="today__choices">
					<button type="button" class="lb-pill" @click="day.reload()">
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
					v-if="day.conflict"
					ref="conflictBox"
					class="today__error today__conflict">
					<p role="alert">
						{{ t('cloudink', 'This day was also changed somewhere else, for example on another device. Nothing has been overwritten. Which version do you want to keep?') }}
					</p>
					<div class="today__versions">
						<div v-for="version in versions" :key="version.id" class="today__version">
							<h3>{{ version.title }}</h3>
							<div
								class="today__other"
								role="region"
								tabindex="0"
								:aria-label="version.title"
								v-text="version.text" />
						</div>
					</div>
					<p id="cloudink-keep-both" class="today__both">
						{{ t('cloudink', '“Keep both” puts both texts into the day, one after the other. Where mood, word or place differ, what you see here stays and the other is noted in the text.') }}
					</p>
					<div class="today__choices">
						<button
							type="button"
							class="lb-pill"
							aria-describedby="cloudink-keep-both"
							@click="day.keepBoth()">
							{{ t('cloudink', 'Keep both') }}
						</button>
						<button type="button" class="lb-pill" @click="day.keepMine()">
							{{ t('cloudink', 'Keep what I see here') }}
						</button>
						<button type="button" class="lb-pill" @click="day.keepTheirs()">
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
					data-tour="mood"
					:modelValue="day.mood"
					:word="day.moodWord"
					:class="{ today__loading: day.loading }"
					@update:modelValue="day.set({ mood: $event })"
					@update:word="day.set({ moodWord: $event })" />

				<div class="today__paper" data-tour="paper" :class="{ today__loading: day.loading, 'today__paper--saved': justSaved }">
					<div class="today__ask">
						<p class="today__question">
							<span aria-hidden="true">💡</span>
							{{ question }}
						</p>
						<button
							type="button"
							class="lb-pill today__template"
							:disabled="day.loading || day.content.includes(question)"
							@click="answer">
							{{ t('cloudink', 'Answer') }}
						</button>
						<button
							v-if="settings.dailyQuestions.length !== 1"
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
						<router-link
							v-if="showTemplates"
							class="today__edit"
							:to="{ name: 'settings', hash: '#prompts' }">
							{{ t('cloudink', 'Edit templates and questions') }}
						</router-link>
					</div>
					<EntryEditor
						v-if="!day.loading"
						:key="`${date}:${day.generation}`"
						ref="editor"
						:modelValue="day.content"
						:autofocus="isToday"
						:coveredBottom="96"
						@update:modelValue="day.write($event)" />
					<div v-else class="today__placeholder" />
					<!-- Stays at the bottom of the window while the paper goes on below it -->
					<div
						class="today__status"
						:class="{ 'today__status--error': day.saveState === 'error' || day.conflict }"
						aria-live="polite">
						<template v-if="day.conflict">
							<AlertCircleOutline :size="16" />
							{{ t('cloudink', 'Not saved: this day was also changed somewhere else.') }}
							<button type="button" class="lb-pill today__template" @click="showConflict">
								{{ t('cloudink', 'Choose a version') }}
							</button>
						</template>
						<template v-else-if="day.saveState === 'saving'">
							{{ t('cloudink', 'Saving …') }}
						</template>
						<template v-else-if="day.saveState === 'error'">
							<AlertCircleOutline :size="16" />
							{{ errorText }}
						</template>
						<template v-else-if="day.saveState === 'saved'">
							<CheckCircleOutline :size="16" />
							{{ t('cloudink', 'Saved') }}
						</template>
					</div>
				</div>

				<ActivityPicker
					v-if="settings.askActivities"
					:key="`activities:${date}`"
					data-tour="extras"
					:modelValue="day.activities"
					:class="{ today__loading: day.loading }"
					@update:modelValue="day.set({ activities: $event })" />

				<DayPlace
					v-if="settings.places && !day.loading"
					:key="date"
					data-tour="extras"
					:modelValue="day.place"
					:weather="day.weather"
					@update:modelValue="day.set({ place: $event })" />

				<DayAttachments v-if="!day.loading" data-tour="extras" :date="date" />
			</template>
		</div>

		<aside class="today__aside">
			<DayContext
				v-if="!day.loading && !day.loadError"
				:date="date"
				:content="day.content"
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
import { useSettingsStore } from '../stores/settings.js'
import { useSummaryStore } from '../stores/summary.js'
import { activityName } from '../utils/activities.js'
import { formatDate, partOfDay, todayIso } from '../utils/dates.js'
import { DayEntry } from '../utils/dayEntry.js'
import { moodByValue } from '../utils/mood.js'
import { dailyQuestion } from '../utils/questions.js'
import { allTemplates, appendLine, appendQuestions, oneDayTemplate } from '../utils/templates.js'

const CLOCK_MS = 15000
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
			// The entry of the day shown, with its saving
			day: new DayEntry({
				uid: getCurrentUser()?.uid ?? 'anon',
				wantsWeather: () => useSettingsStore().weather,
				stored: (shown) => this.onStored(shown),
			}),

			focus: false,
			justSaved: false,
			// Page to open once the user agrees to lose unsaved text
			blocked: null,
			newDay: false,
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
			const all = allTemplates(this.settings.templates).filter((tpl) => !tpl.hidden)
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
			return dailyQuestion(this.date, this.skipped, this.settings.dailyQuestions)
		},

		// On the day of the year its own questions are always offered
		visibleTemplates() {
			return this.showTemplates ? this.templates : this.templates.filter((tpl) => tpl.id === 'one-day')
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

		longDate() {
			return formatDate(this.date, { weekday: 'long', day: 'numeric', month: 'long' })
		},

		errorText() {
			return this.day.draftStored
				? t('cloudink', 'Not saved yet. Your text is kept on this device and will be saved again.')
				: t('cloudink', 'Not saved yet, and this browser cannot keep a copy. Leave this page open until it is saved.')
		},

		// Both sides of a conflict, so that they can be compared
		versions() {
			return [
				{ id: 'mine', title: t('cloudink', 'What you see here'), text: this.versionText(this.day.current()) },
				{ id: 'theirs', title: t('cloudink', 'The other version'), text: this.versionText(this.day.conflict) },
			]
		},
	},

	watch: {
		date: {
			immediate: true,
			handler() {
				this.skipped = 0
				this.showTemplates = false
				this.blocked = null
				this.newDay = false
				this.day.open(this.date)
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
		this.setFocus(false)
		this.day.close()
	},

	methods: {
		showConflict() {
			this.$refs.conflictBox?.scrollIntoView({ block: 'start', behavior: 'smooth' })
			this.$refs.conflictBox?.querySelector('button')?.focus({ preventScroll: true })
		},

		// Everything a version holds, as plain text
		versionText(entry) {
			const known = new Map(this.settings.activities.map((activity) => [activity.id, activity]))
			const names = (entry?.activities ?? []).map((id) => activityName(known.get(id) ?? { id }))
			const feeling = [entry?.mood && moodByValue(entry.mood).label(), entry?.moodWord].filter(Boolean).join(', ')
			const place = entry?.place
			let pin = ''
			if (place?.lat !== undefined) {
				const position = `${place.lat.toFixed(3)}, ${place.lon.toFixed(3)}`
				pin = t('cloudink', 'Pin at {position}', { position }, { escape: false })
			} else if (place?.pin) {
				pin = t('cloudink', 'pin not confirmed yet')
			}
			const where = [place?.name, pin].filter(Boolean).join(' · ')
			const facts = [
				feeling && `${t('cloudink', 'Mood')}: ${feeling}`,
				where && `${t('cloudink', 'Place')}: ${where}`,
				names.length > 0 && `${t('cloudink', 'Activities')}: ${names.join(', ')}`,
			].filter(Boolean).join('\n')
			return [facts, entry?.content].filter(Boolean).join('\n\n') || t('cloudink', 'This version is empty.')
		},

		onOnline() {
			this.day.retry()
		},

		onStored(shown) {
			if (shown) {
				// Nothing is at risk any more
				this.blocked = null
				this.flashSaved()
			}
			this.summary.refresh()
		},

		insertLine(line) {
			this.day.insert(appendLine(this.day.content, line))
			this.$refs.editor?.setContent(this.day.content)
		},

		answer() {
			this.useTemplate({ questions: [this.question] })
		},

		useTemplate(tpl) {
			this.day.insert(appendQuestions(this.day.content, tpl.questions), tpl.questions)
			this.$refs.editor?.setContent(this.day.content)
		},

		// Leaving is safe once the text is on the server or in the draft
		async mayLeave(to) {
			const sameDay = ['today', 'day'].includes(to.name) && (to.params.date || this.today) === this.date
			if (sameDay) {
				return true
			}
			await this.day.flush()
			if (this.day.dirty && !this.day.draftStored) {
				this.blocked = to.fullPath
				return false
			}
			// The status under the editor goes with the page, so say it once more
			if (this.day.dirty) {
				const date = formatDate(this.date)
				showWarning(this.day.conflict
					? t('cloudink', 'The entry for {date} was changed somewhere else. Open it to choose a version.', { date })
					: t('cloudink', 'The entry for {date} is not saved yet. It is kept in this browser and sent later.', { date }))
			}
			return true
		},

		leaveAnyway() {
			const target = this.blocked
			this.day.abandon()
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
				const idle = Date.now() - this.day.lastInput > IDLE_MS
				if (idle && !this.day.unsaved) {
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
			if (this.day.unsaved) {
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

.today__edit {
	/* As high as the templates next to it, to be hit as easily */
	display: inline-flex;
	align-items: center;
	min-height: 30px;
	margin-inline-start: 6px;
	font-size: 13px;
	text-decoration: underline;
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

.today__versions {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
	gap: 8px;
	margin-top: 10px;

	h3 {
		margin: 0 0 4px;
		font-size: 14px;
		font-weight: 700;
	}
}

.today__version {
	min-width: 0;
}

.today__both {
	font-size: 13px;
}

.cloudink .today__error p.today__both {
	margin-top: 10px;
}

.today__other {
	max-height: 240px;
	overflow: auto;
	padding: 8px 10px;
	border-radius: 10px;
	background: var(--j-surface);
	white-space: pre-wrap;
	overflow-wrap: anywhere;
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
