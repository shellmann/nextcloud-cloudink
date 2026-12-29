<template>
	<section class="files" :aria-label="t('cloudink', 'Photos and voice notes')">
		<ul v-if="files.length" class="files__list">
			<li
				v-for="(file, i) in sorted"
				:key="file.id"
				class="files__item"
				:class="[`files__item--${file.kind}`, { 'files__item--wide': i === 0 && images % 2 === 1 }]">
				<a v-if="file.kind === 'image'" :href="fileUrl(file)" :aria-label="file.name">
					<img :src="previewUrl(file)" :alt="file.name" loading="lazy">
				</a>
				<template v-else>
					<span class="files__name">{{ file.name }}</span>
					<audio
						controls
						preload="none"
						:src="davUrl(file)"
						:aria-label="file.name" />
				</template>
				<button
					type="button"
					class="lb-pill files__remove"
					:aria-label="removeLabel(file)"
					@click="remove(file)">
					{{ confirming === file.id ? t('cloudink', 'Really delete?') : t('cloudink', 'Delete') }}
				</button>
			</li>
		</ul>

		<ul v-if="pending.length" class="files__pending">
			<li v-for="item in pending" :key="item.id">
				<span>{{ pendingText(item) }}</span>
				<template v-if="!item.sending">
					<button
						v-if="!item.discarded"
						type="button"
						class="lb-pill"
						@click="retry(item)">
						{{ t('cloudink', 'Upload now') }}
					</button>
					<button type="button" class="lb-pill" @click="discard(item)">
						{{ confirming === item.id ? t('cloudink', 'Really discard?') : t('cloudink', 'Discard') }}
					</button>
				</template>
			</li>
		</ul>

		<div class="files__actions">
			<button
				type="button"
				class="lb-pill"
				:disabled="busy"
				@click="$refs.input.click()">
				<ImagePlusOutline :size="18" />
				{{ t('cloudink', 'Add photo') }}
			</button>
			<input
				ref="input"
				type="file"
				accept="image/*,audio/*"
				multiple
				hidden
				@change="onFiles">
			<template v-if="canRecord">
				<template v-if="recording">
					<button type="button" class="lb-pill files__stop" @click="stop(true)">
						<StopCircleOutline :size="18" />
						{{ t('cloudink', 'Stop and save') }}
					</button>
					<button type="button" class="lb-pill" @click="stop(false)">
						{{ t('cloudink', 'Discard') }}
					</button>
					<span class="files__time">{{ elapsed }}</span>
				</template>
				<button
					v-else
					type="button"
					class="lb-pill"
					:disabled="busy"
					@click="record">
					<MicrophoneOutline :size="18" />
					{{ t('cloudink', 'Record voice note') }}
				</button>
			</template>
		</div>
		<p class="files__status" aria-live="polite">
			{{ status }}
		</p>
	</section>
</template>

<script>
import { getCurrentUser } from '@nextcloud/auth'
import { showError, showWarning } from '@nextcloud/dialogs'
import { t } from '@nextcloud/l10n'
import { generateRemoteUrl, generateUrl } from '@nextcloud/router'
import ImagePlusOutline from 'vue-material-design-icons/ImagePlusOutline.vue'
import MicrophoneOutline from 'vue-material-design-icons/MicrophoneOutline.vue'
import StopCircleOutline from 'vue-material-design-icons/StopCircleOutline.vue'
import { addAttachment, fetchAttachments, removeAttachment } from '../api.js'
import { useLockStore } from '../stores/lock.js'
import { useRecordingsStore } from '../stores/recordings.js'
import { formatDate } from '../utils/dates.js'

const MAX_BYTES = 25 * 1024 * 1024

export default {
	name: 'DayAttachments',
	components: { ImagePlusOutline, MicrophoneOutline, StopCircleOutline },

	props: {
		date: {
			type: String,
			required: true,
		},
	},

	data() {
		return {
			files: [],
			busy: false,
			recording: false,
			seconds: 0,
			// '', or what went wrong or is going on
			status: '',
			confirming: null,
		}
	},

	computed: {
		lock() {
			return useLockStore()
		},

		recordings() {
			return useRecordingsStore()
		},

		images() {
			return this.files.filter((file) => file.kind === 'image').length
		},

		// Photos first, so that they form one block
		sorted() {
			return [...this.files].sort((a, b) => Number(a.kind !== 'image') - Number(b.kind !== 'image'))
		},

		// Voice notes of this day that the server does not have yet
		pending() {
			return this.recordings.items.filter((item) => item.date === this.date)
		},

		// Browsers offer the microphone only over https (or on the machine itself)
		canRecord() {
			return Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder)
		},

		elapsed() {
			return `${Math.floor(this.seconds / 60)}:${String(this.seconds % 60).padStart(2, '0')}`
		},
	},

	watch: {
		// A locked page must not go on listening: what was said is kept
		'lock.locked': function(locked) {
			if (locked) {
				this.stop(true)
			}
		},

		// Also when it was sent from the background
		'recordings.uploaded': function(uploaded) {
			if (uploaded?.date === this.date) {
				this.files = uploaded.files
				this.status = t('cloudink', 'Saved')
			}
		},

		date: {
			immediate: true,
			handler(date, before) {
				if (before) {
					// A running recording belongs to the day it was started on
					this.stop(true)
				}
				this.load()
			},
		},
	},

	created() {
		// Counts the recordings asked for; one that was given up does not start
		this.asked = 0
	},

	mounted() {
		window.addEventListener('beforeunload', this.onBeforeUnload)
	},

	beforeUnmount() {
		window.removeEventListener('beforeunload', this.onBeforeUnload)
		this.gone = true
		// The upload goes on in the store after this page is gone
		this.stop(true)
	},

	methods: {
		async load() {
			const date = this.date
			this.files = []
			this.status = ''
			this.confirming = null
			const uploaded = this.recordings.uploaded
			try {
				const files = await fetchAttachments(date)
				// A recording sent meanwhile brought the newer list
				const outdated = this.recordings.uploaded !== uploaded && this.recordings.uploaded?.date === date
				if (date === this.date && !outdated) {
					this.files = files
				}
			} catch (e) {
				console.error('Cloudink: could not load attachments', e)
			}
		},

		async upload(date, file, name) {
			if (file.size > MAX_BYTES) {
				this.status = t('cloudink', '{name} is larger than 25 MB.', { name }, { escape: false })
				return
			}
			this.busy = true
			this.status = t('cloudink', 'Uploading …')
			try {
				const files = await addAttachment(date, file, name)
				if (date === this.date) {
					this.files = files
					this.status = t('cloudink', 'Saved')
				}
			} catch (e) {
				console.error('Cloudink: upload failed', e)
				const message = t('cloudink', '{name} could not be uploaded.', { name }, { escape: false })
				this.status = message
				// The page may be gone already, and nobody would see it
				if (this.gone) {
					showError(message)
				}
			} finally {
				this.busy = false
			}
		},

		async onFiles(event) {
			const date = this.date
			const files = [...event.target.files]
			event.target.value = ''
			for (const file of files) {
				await this.upload(date, file, file.name)
			}
		},

		async record() {
			const date = this.date
			const asked = ++this.asked
			let stream
			try {
				stream = await navigator.mediaDevices.getUserMedia({ audio: true })
			} catch (e) {
				console.error('Cloudink: no microphone', e)
				this.status = t('cloudink', 'The microphone is not available. Check the permission in your browser.')
				return
			}
			// The browser may ask for permission for a long time: meanwhile the
			// page may be locked, on another day or gone, and must not listen
			if (asked !== this.asked || this.gone || date !== this.date || this.lock.locked) {
				stream.getTracks().forEach((track) => track.stop())
				return
			}
			// Chrome and Firefox record WebM, Safari MP4
			const type = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4'
			// Speech needs little: 25 MB are more than an hour
			const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 48000 })
			const chunks = []
			let size = 0
			const time = new Date().toTimeString().slice(0, 5).replace(':', '.')
			const name = `${t('cloudink', 'Voice note')} ${time}.${type === 'audio/webm' ? 'webm' : 'm4a'}`
			recorder.addEventListener('dataavailable', (event) => {
				chunks.push(event.data)
				size += event.data.size
				// Stop before the server would refuse the whole recording
				if (size > MAX_BYTES - 1024 * 1024 && this.recorder === recorder) {
					this.stop(true)
					this.status = t('cloudink', 'The recording was stopped at 25 MB.')
				}
			})
			recorder.addEventListener('stop', () => {
				stream.getTracks().forEach((track) => track.stop())
				// It stopped by itself, e.g. the microphone was unplugged: keep what was said
				if (this.recorder === recorder) {
					this.finish(true)
				}
				if (recorder.keep) {
					// Takes the recording over at once, before it waits for anything
					this.keep(date, name, new Blob(chunks, { type }))
					this.recordings.closing--
				}
			})
			// In pieces, to watch the size
			recorder.start(1000)
			this.recorder = recorder
			this.recording = true
			this.recordings.live = true
			this.seconds = 0
			this.status = t('cloudink', 'Recording')
			this.timer = setInterval(() => this.seconds++, 1000)
		},

		stop(keep) {
			// Also gives up one that still waits for the permission
			this.asked++
			const recorder = this.recorder
			if (recorder) {
				this.finish(keep)
				recorder.stop()
			}
		},

		// The recording is over; the audio arrives a moment later
		finish(keep) {
			const recorder = this.recorder
			this.recorder = null
			clearInterval(this.timer)
			this.recording = false
			this.recordings.live = false
			this.status = ''
			recorder.keep = keep
			if (keep) {
				this.recordings.closing++
			}
		},

		async keep(date, name, blob) {
			if (await this.recordings.add(date, name, blob) !== 'failed') {
				return
			}
			const message = this.keptMessage(date)
			if (this.gone || date !== this.date) {
				showWarning(message)
			} else {
				this.status = message
			}
		},

		keptMessage(date) {
			return this.recordings.unsaved
				? t('cloudink', 'The voice note from {date} could not be uploaded. Do not close this page.', { date: formatDate(date) })
				: t('cloudink', 'The voice note from {date} could not be uploaded. It is kept in this browser.', { date: formatDate(date) })
		},

		pendingText(item) {
			if (item.discarded) {
				return t('cloudink', '{name} is discarded, but the browser could not delete it yet.', { name: item.name }, { escape: false })
			}
			return item.sending
				? t('cloudink', '{name} is being uploaded', { name: item.name }, { escape: false })
				: t('cloudink', '{name} is not uploaded yet', { name: item.name }, { escape: false })
		},

		async retry(item) {
			this.status = ''
			if (await this.recordings.send(item.id, true) === 'failed') {
				this.status = this.keptMessage(item.date)
			}
		},

		async discard(item) {
			if (this.confirming !== item.id) {
				this.confirming = item.id
				return
			}
			this.confirming = null
			this.status = ''
			const result = await this.recordings.discard(item.id)
			const name = { name: item.name }
			if (result === 'busy') {
				showError(t('cloudink', '{name} is being uploaded in another tab.', name, { escape: false }))
			} else if (result === 'unnoted') {
				showError(t('cloudink', '{name} could not be discarded and may be uploaded later.', name, { escape: false }))
			} else if (result === 'kept') {
				this.status = t('cloudink', '{name} is discarded, but the browser could not delete it yet.', name, { escape: false })
			}
		},

		// A recording in progress, or one the browser could not keep
		onBeforeUnload(event) {
			if (this.recording || this.recordings.unsaved) {
				event.preventDefault()
				event.returnValue = ''
			}
		},

		async remove(file) {
			if (this.confirming !== file.id) {
				this.confirming = file.id
				return
			}
			const date = this.date
			this.confirming = null
			try {
				const files = await removeAttachment(date, file.id)
				if (date === this.date) {
					this.files = files
					this.status = t('cloudink', 'Moved to the trash bin of your files.')
				}
			} catch (e) {
				console.error('Cloudink: could not delete', e)
				this.status = t('cloudink', 'The file could not be deleted.')
			}
		},

		removeLabel(file) {
			return this.confirming === file.id
				? t('cloudink', 'Really delete? {name}', { name: file.name }, { escape: false })
				: t('cloudink', 'Delete {name}', { name: file.name }, { escape: false })
		},

		fileUrl(file) {
			return generateUrl(`/f/${file.id}`)
		},

		previewUrl(file) {
			// Kept in its proportions, the page crops it to the tile
			return generateUrl(`/core/preview?fileId=${file.id}&x=1024&y=1024&a=1`)
		},

		davUrl(file) {
			const path = file.path.split('/').map(encodeURIComponent).join('/')
			return generateRemoteUrl(`dav/files/${encodeURIComponent(getCurrentUser().uid)}${path}`)
		},
	},
}
</script>

<style scoped lang="scss">
.files {
	margin-top: 14px;
}

.files__list {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 6px;
	margin: 0 0 10px;
	padding: 0;
	list-style: none;
}

.files__item {
	position: relative;
	overflow: hidden;
	border-radius: 14px;
	background: var(--j-surface);

	a {
		display: block;
		height: 100%;
	}

	img {
		display: block;
		width: 100%;
		height: 100%;
		aspect-ratio: 1;
		// large, but never the whole screen
		max-height: 320px;
		object-fit: cover;
	}

	// With an odd number of photos the first takes the whole width
	&--wide {
		grid-column: 1 / -1;

		img {
			aspect-ratio: 16 / 10;
		}
	}

	&--image .files__remove {
		position: absolute;
		top: 8px;
		right: 8px;
		background-color: var(--j-surface);
		opacity: 0.92;
	}

	// With a mouse the button waits until it is wanted; the keyboard finds it
	@media (hover: hover) {
		&--image .files__remove {
			opacity: 0;
		}

		&--image:hover .files__remove,
		&--image:focus-within .files__remove {
			opacity: 0.95;
		}
	}

	&--audio {
		display: flex;
		grid-column: 1 / -1;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
		padding: 10px;

		audio {
			max-width: 100%;
		}
	}
}

.files__name {
	font-size: 13px;
	color: var(--j-text-soft);
}

.files__remove {
	min-height: 28px;
	padding: 1px 12px;
	font-size: 12px;
}

.files__pending {
	margin: 0 0 10px;
	padding: 0;
	list-style: none;

	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-bottom: 6px;
	}
}

.files__actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
}

.files__stop {
	outline: 2px solid var(--j-accent);
}

.files__time {
	font-variant-numeric: tabular-nums;
	color: var(--j-text-soft);
}

.files__status {
	min-height: 20px;
	margin: 6px 0 0;
	font-size: 13px;
	color: var(--j-text-soft);
}
</style>
