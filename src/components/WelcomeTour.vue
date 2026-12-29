<template>
	<!-- On the body: it lies over the navigation and the pages alike -->
	<Teleport to="body">
		<div
			v-show="!waiting"
			ref="layer"
			class="tour cloudink-dialog"
			@mousedown="keepFocus">
			<div
				v-if="mark"
				class="tour__mark"
				:style="mark"
				aria-hidden="true" />
			<div v-else class="tour__dim" aria-hidden="true" />
			<div
				ref="card"
				class="tour__card"
				:class="{ 'tour__card--centred': !card }"
				:style="card"
				role="dialog"
				aria-modal="true"
				aria-labelledby="cloudink-tour-title">
				<!-- The logo says what the title says too -->
				<img
					v-if="step.image"
					class="tour__logo"
					:src="step.image"
					alt=""
					width="80"
					height="80">
				<!-- Read out when the step changes -->
				<div aria-live="polite" aria-atomic="true">
					<h2 id="cloudink-tour-title" class="tour__title">
						{{ step.title }}
					</h2>
					<p v-for="text in step.texts" :key="text" class="tour__text">
						{{ text }}
					</p>
					<p class="tour__count">
						{{ t('cloudink', 'Step {step} of {total}', { step: index + 1, total: steps.length }) }}
					</p>
				</div>
				<div class="tour__actions">
					<NcButton v-if="!last" variant="tertiary" @click="skip">
						{{ t('cloudink', 'Skip tour') }}
					</NcButton>
					<NcButton v-if="index > 0" @click="go(index - 1)">
						{{ t('cloudink', 'Back') }}
					</NcButton>
					<NcButton ref="next" variant="primary" @click="next">
						{{ last ? t('cloudink', 'Start writing') : t('cloudink', 'Next') }}
					</NcButton>
				</div>
			</div>
		</div>
	</Teleport>
</template>

<script>
import { t } from '@nextcloud/l10n'
import { imagePath } from '@nextcloud/router'
import NcButton from '@nextcloud/vue/components/NcButton'
import { useSettingsStore } from '../stores/settings.js'
import { useTourStore } from '../stores/tour.js'
import { markAround, NARROW, placeCard } from '../utils/tourPlace.js'

/** How often the marked place is looked at again: pages fill in bit by bit */
const LOOK_MS = 150
/** Without its place after this time, a step is shown in the middle */
const FIND_MS = 1500

/**
 * The pages the tour goes through. A target is what carries data-tour="…".
 * What is switched off in the settings is not talked about.
 *
 * @param {object} settings the settings store
 */
function tourSteps(settings) {
	return [
		{
			route: 'today',
			image: imagePath('cloudink', 'logo.svg'),
			title: t('cloudink', 'Welcome to Cloudink'),
			texts: [t('cloudink', 'A few lines a day are enough. This short tour shows you around.')],
		},
		{
			route: 'today',
			target: 'paper',
			title: t('cloudink', 'Write here'),
			texts: [
				t('cloudink', 'This is today. Write a few lines, they are saved as you type.'),
				t('cloudink', 'If you do not know where to start, take the question of the day or one of your own writing prompts.'),
			],
		},
		settings.mood && {
			route: 'today',
			target: 'mood',
			title: t('cloudink', 'How was your day?'),
			texts: [t('cloudink', 'Pick a face for your mood. You can add a word to it.')],
		},
		{
			route: 'today',
			target: 'extras',
			title: t('cloudink', 'More about the day'),
			texts: [
				settings.askActivities && t('cloudink', 'Tap what you did.'),
				t('cloudink', 'You can add photos and voice notes. They stay ordinary files in your Nextcloud.'),
			].filter(Boolean),
		},
		{
			route: 'journal',
			target: 'tabs',
			title: t('cloudink', 'Your journal'),
			texts: [t('cloudink', 'The days you wrote, as a list, in a calendar or as photos. Search finds them again.')],
		},
		{
			route: 'onThisDay',
			target: 'tabs',
			title: t('cloudink', 'Looking back'),
			texts: [
				t('cloudink', '"On this day" brings back what you wrote in earlier years.'),
				settings.statistics && t('cloudink', 'The statistics show how your mood went.'),
			].filter(Boolean),
		},
		{
			route: 'settings',
			target: 'places',
			title: t('cloudink', 'Make it yours'),
			texts: [
				t('cloudink', 'Place, weather and map stay off until you switch them on here.'),
				t('cloudink', 'On this page you also set a daily reminder and choose a folder for your photos.'),
			],
		},
		{
			route: 'privacy',
			target: 'e2e',
			title: t('cloudink', 'Good to know'),
			texts: [
				t('cloudink', 'Your entries are not end-to-end encrypted: whoever administers your Nextcloud can read them.'),
				t('cloudink', 'Further down on this page you can lock Cloudink with a PIN.'),
			],
		},
		{
			route: 'settings',
			target: 'about',
			title: t('cloudink', 'That is the tour'),
			texts: [t('cloudink', 'You can start it again here, under Settings › About.')],
		},
	].filter(Boolean)
}

export default {
	name: 'WelcomeTour',
	components: { NcButton },

	data() {
		return { mark: null, card: null, waiting: false }
	},

	computed: {
		tour() {
			return useTourStore()
		},

		steps() {
			return tourSteps(useSettingsStore())
		},

		index() {
			return Math.min(this.tour.step, this.steps.length - 1)
		},

		step() {
			return this.steps[this.index]
		},

		last() {
			return this.index === this.steps.length - 1
		},
	},

	watch: {
		// The browser's Back or Forward: the page is no longer the one explained
		'$route.name': function(name) {
			if (!this.left && name !== this.step.route) {
				this.end()
			}
		},
	},

	created() {
		// Where to go back to when the tour is left early
		this.tour.origin ??= this.$route.fullPath
	},

	mounted() {
		this.shutBehind()
		window.addEventListener('keydown', this.onKey, true)
		window.addEventListener('resize', this.look)
		this.timer = setInterval(this.look, LOOK_MS)
		// Again after a lock: at the step it was on
		this.go(this.index)
	},

	beforeUnmount() {
		this.release()
	},

	methods: {
		// Nothing behind the tour can be used or focused while it shows
		shutBehind() {
			this.shut = []
			this.shutAll(document.body.children)
			// Also what is put on the page later
			this.added = new MutationObserver((changes) => {
				changes.forEach(({ addedNodes }) => this.shutAll(addedNodes))
			})
			this.added.observe(document.body, { childList: true })
		},

		shutAll(nodes) {
			for (const element of nodes) {
				// A dialog is left alone: it has to take the focus, see look()
				const dialog = element.matches?.('.modal-mask') || element.querySelector?.('.modal-mask')
				if (element.nodeType === Node.ELEMENT_NODE && !element.contains(this.$refs.layer) && !dialog && !element.inert) {
					element.inert = true
					this.shut.push(element)
				}
			}
		},

		openBehind() {
			this.added?.disconnect()
			this.shut?.forEach((element) => {
				element.inert = false
			})
			this.shut = null
		},

		release() {
			this.openBehind()
			clearInterval(this.timer)
			window.removeEventListener('keydown', this.onKey, true)
			window.removeEventListener('resize', this.look)
		},

		// On "Next", so that Enter goes on
		focusNext() {
			this.$refs.next?.$el.focus?.()
		},

		async go(index) {
			this.tour.step = index
			this.since = Date.now()
			this.shown = false
			const { route } = this.step
			if (this.$route.name !== route) {
				await this.$router.push({ name: route })
			}
			await this.$nextTick()
			this.look()
			// The button used may be gone with the step
			this.focusNext()
		},

		/** Marks the place of the step and puts the card next to it */
		look() {
			// Another dialog goes first, such as Nextcloud's own welcome for new accounts
			const other = document.querySelector('.modal-mask:not([style*="display: none"])') !== null
			if (other !== this.waiting) {
				this.waiting = other
				if (other) {
					this.openBehind()
				} else {
					this.shutBehind()
					this.$nextTick(this.focusNext)
				}
			}
			if (other) {
				return
			}
			const { target } = this.step
			const view = { width: window.innerWidth, height: window.innerHeight }
			const elements = target ? [...document.querySelectorAll(`[data-tour="${target}"]`)] : []
			const first = elements.find((element) => element.getBoundingClientRect().height > 0)
			if (first) {
				const rect = first.getBoundingClientRect()
				// Once per step, and again when the page has pushed it out of the window
				if (!this.shown || rect.top > view.height - 80 || rect.bottom < 80) {
					this.shown = true
					const top = view.width < NARROW || rect.height > view.height * 0.6
					first.scrollIntoView?.({ block: top ? 'start' : 'center' })
				}
			}
			const mark = markAround(elements, view)
			if (!mark) {
				// The next page may still be loading: stay where the last step was
				if (!target || Date.now() - this.since > FIND_MS) {
					this.mark = null
					this.card = null
				}
				return
			}
			const { offsetWidth: width = 0, offsetHeight: height = 0 } = this.$refs.card ?? {}
			const card = placeCard(mark, { width, height }, view)
			// On a narrow screen a long place runs under the card: the mark ends above it
			const end = view.width < NARROW && card.top > mark.top ? Math.min(mark.bottom, card.top - 8) : mark.bottom
			this.mark = {
				top: `${mark.top}px`,
				left: `${mark.left}px`,
				width: `${mark.width}px`,
				height: `${end - mark.top}px`,
			}
			this.card = { top: `${card.top}px`, left: `${card.left}px` }
		},

		onKey(event) {
			if (this.waiting) {
				return
			}
			if (event.key === 'Escape') {
				event.preventDefault()
				event.stopPropagation()
				this.skip()
			} else if (event.key === 'Tab') {
				// Round the buttons of the card, not on to the browser or the page
				event.preventDefault()
				const buttons = [...this.$refs.card.querySelectorAll('button')]
				const at = buttons.indexOf(document.activeElement)
				const to = event.shiftKey ? (at <= 0 ? buttons.length : at) - 1 : (at + 1) % buttons.length
				buttons[to]?.focus()
			}
		},

		// A click beside the card must not take the focus away from it
		keepFocus(event) {
			if (!this.$refs.card.contains(event.target)) {
				event.preventDefault()
			}
		},

		next() {
			if (!this.last) {
				this.go(this.index + 1)
				return
			}
			this.leave({ name: 'today' })
		},

		skip() {
			this.leave(this.tour.origin)
		},

		leave(to) {
			this.end()
			this.$router.push(to)
		},

		// Before going anywhere: the page that follows may want the focus
		end() {
			this.left = true
			this.release()
			this.tour.close()
		},
	},
}
</script>

<style scoped lang="scss">
// Over Nextcloud's header and dialogs
.tour {
	position: fixed;
	inset: 0;
	z-index: 10000;
}

.tour__dim {
	position: absolute;
	inset: 0;
	background: rgba(0, 0, 0, 0.6);
}

// Its shadow dims everything around it
.tour__mark {
	position: absolute;
	box-sizing: border-box;
	border: 3px solid var(--j-accent);
	border-radius: var(--j-radius);
	box-shadow: 0 0 0 200vmax rgba(0, 0, 0, 0.6);
}

.tour__card {
	position: absolute;
	box-sizing: border-box;
	width: 380px;
	max-height: calc(100% - 32px);
	overflow-y: auto;
	padding: 20px;
	border-radius: var(--j-radius);
	background: var(--j-surface);
	color: var(--j-text);
	box-shadow: 0 8px 32px rgba(0, 0, 0, 0.35);
	text-align: center;
}

.tour__card--centred {
	top: 50%;
	left: 50%;
	transform: translate(-50%, -50%);
}

@media (max-width: 639px) {
	.tour__card {
		width: calc(100% - 32px);
		// Room for three buttons in one line
		padding: 20px 12px;
	}
}

@media (prefers-reduced-motion: no-preference) {
	.tour__mark {
		transition: top 0.2s, left 0.2s, width 0.2s, height 0.2s;
	}
}

.tour__logo {
	display: block;
	margin: 0 auto 8px;
}

.tour__title {
	margin: 0;
	font-size: 20px;
}

.tour__text {
	margin: 10px 0 0;
	line-height: 1.5;
}

.tour__count {
	margin-top: 12px;
	font-size: 13px;
	color: var(--color-text-maxcontrast);
}

.tour__actions {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 8px;
	margin-top: 12px;
}
</style>
