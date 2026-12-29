<template>
	<Teleport to="body">
		<div
			class="cloudink-lock"
			role="dialog"
			aria-modal="true"
			aria-labelledby="cloudink-lock-title"
			aria-describedby="cloudink-lock-what">
			<div class="cloudink-lock__card">
				<h2 id="cloudink-lock-title">
					{{ t('cloudink', 'Cloudink is locked') }}
				</h2>

				<form v-if="!forgot" class="cloudink-lock__form" @submit.prevent="unlock">
					<label for="cloudink-lock-pin">{{ t('cloudink', 'PIN') }}</label>
					<input
						id="cloudink-lock-pin"
						ref="pin"
						v-model="pin"
						type="password"
						inputmode="numeric"
						autocomplete="off"
						maxlength="12"
						:aria-invalid="message ? 'true' : undefined"
						:aria-describedby="message ? 'cloudink-lock-message' : undefined">
					<button type="submit" :disabled="busy || wait > 0">
						{{ t('cloudink', 'Unlock') }}
					</button>
				</form>

				<form v-else class="cloudink-lock__form" @submit.prevent="reset">
					<p>{{ t('cloudink', 'Your Nextcloud password removes the PIN lock. You can then set a new PIN under Privacy.') }}</p>
					<label for="cloudink-lock-password">{{ t('cloudink', 'Nextcloud password') }}</label>
					<input
						id="cloudink-lock-password"
						ref="password"
						v-model="password"
						type="password"
						autocomplete="current-password"
						:aria-describedby="message ? 'cloudink-lock-message' : undefined">
					<button type="submit" :disabled="busy || !password">
						{{ t('cloudink', 'Remove the PIN lock') }}
					</button>
				</form>

				<p id="cloudink-lock-message" class="cloudink-lock__message" role="alert">
					{{ message }}
				</p>
				<!-- Not announced every second; the message above says it once -->
				<p v-if="wait > 0" class="cloudink-lock__wait">
					{{ waitText }}
				</p>

				<p id="cloudink-lock-what" class="cloudink-lock__what">
					{{ t('cloudink', 'The PIN only keeps curious eyes off this page. It is not encryption and does not protect your data from server administrators or anyone with technical access.') }}
				</p>
				<p class="cloudink-lock__links">
					<button type="button" class="cloudink-lock__link cloudink-lock__forgot" @click="toggle">
						{{ forgot ? t('cloudink', 'Back to the PIN') : t('cloudink', 'Forgot your PIN?') }}
					</button>
					<a :href="home">{{ t('cloudink', 'Leave Cloudink') }}</a>
				</p>
			</div>
		</div>
	</Teleport>
</template>

<script>
import { getCurrentUser } from '@nextcloud/auth'
import { t } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import { resetLock } from '../api.js'
import { useLockStore } from '../stores/lock.js'
import { clock, pinError } from '../utils/lockErrors.js'

export default {
	name: 'LockScreen',

	data() {
		return { pin: '', password: '', forgot: false, busy: false, message: '', wait: 0 }
	},

	computed: {
		home() {
			return generateUrl('/')
		},

		waitText() {
			return t('cloudink', 'Time left: {time}', { time: clock(this.wait) })
		},
	},

	created() {
		// Before anything is hidden: where to go back to
		this.before = document.activeElement
	},

	mounted() {
		// The hidden page hears no keys: its shortcuts would still work, and the
		// focus trap of an open dialog would keep the Tab key to itself. What the
		// browser does with a key, like moving on, happens all the same
		window.addEventListener('keydown', this.swallow, true)
		// Hides everything else: nothing to see, to reach by keyboard or to read
		document.body.classList.add('cloudink-locked')
		this.$nextTick(() => this.$refs.pin?.focus())
	},

	beforeUnmount() {
		window.removeEventListener('keydown', this.swallow, true)
		clearInterval(this.timer)
		document.body.classList.remove('cloudink-locked')
		const before = this.before
		setTimeout(() => {
			if (before?.isConnected && before !== document.body) {
				before.focus()
			}
		})
	},

	methods: {
		swallow(event) {
			event.stopPropagation()
		},

		async unlock() {
			if (this.busy || this.wait > 0) {
				return
			}
			this.busy = true
			this.message = ''
			try {
				await useLockStore().unlock(this.pin)
			} catch (e) {
				const { text, wait } = pinError(e)
				this.message = text
				this.countDown(wait)
				this.pin = ''
				this.$nextTick(() => this.$refs.pin?.focus())
			} finally {
				this.busy = false
			}
		},

		async reset() {
			this.busy = true
			this.message = ''
			try {
				useLockStore().changed(await resetLock(getCurrentUser().uid, this.password))
			} catch (e) {
				console.error('Cloudink: could not remove the PIN', e)
				this.message = e.response?.status === 403
					? t('cloudink', 'That password was not accepted.')
					: t('cloudink', 'The PIN lock could not be removed. Try again later.')
			} finally {
				this.password = ''
				this.busy = false
			}
		},

		toggle() {
			this.forgot = !this.forgot
			this.message = ''
			this.password = ''
			this.pin = ''
			this.$nextTick(() => (this.forgot ? this.$refs.password : this.$refs.pin)?.focus())
		},

		countDown(seconds) {
			clearInterval(this.timer)
			this.wait = seconds
			if (seconds > 0) {
				// By the clock: a tab in the background gets fewer ticks
				const until = Date.now() + seconds * 1000
				this.timer = setInterval(() => {
					this.wait = Math.max(0, Math.ceil((until - Date.now()) / 1000))
					if (this.wait === 0) {
						clearInterval(this.timer)
						this.message = ''
					}
				}, 1000)
			}
		},
	},
}
</script>

<style lang="scss">
// Not scoped: the screen lives directly in <body>
body.cloudink-locked > *:not(.cloudink-lock) {
	display: none !important;
}

.cloudink-lock {
	position: fixed;
	inset: 0;
	z-index: 100000;
	display: flex;
	overflow: auto;
	padding: 24px;
	background: var(--color-main-background);
	color: var(--color-main-text);

	&__card {
		width: min(100%, 420px);
		margin: auto;
		text-align: center;
	}

	h2 {
		font-size: 22px;
		font-weight: 700;
	}

	&__form {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;

		input {
			width: 220px;
			text-align: center;
		}
	}

	&__message {
		min-height: 22px;
		color: var(--color-text-error, var(--color-error));
	}

	&__what {
		font-size: 13px;
		color: var(--color-text-maxcontrast);
	}

	&__links {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 16px;
		margin-top: 16px;

		a {
			align-self: center;
			text-decoration: underline;
		}
	}
}
</style>
