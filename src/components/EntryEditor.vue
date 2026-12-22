<template>
	<div class="editor" :class="{ 'editor--readonly': readonly, 'editor--notools': !tools }">
		<p v-if="mode === 'plain' && readonly" class="editor__text">
			{{ modelValue }}
		</p>
		<label v-if="mode === 'plain' && !readonly" :for="inputId" class="hidden-visually">{{ t('cloudink', 'Your entry') }}</label>
		<textarea
			v-if="mode === 'plain' && !readonly"
			:id="inputId"
			ref="textarea"
			class="editor__plain"
			:value="modelValue"
			:placeholder="t('cloudink', 'What is on your mind today?')"
			@input="$emit('update:modelValue', $event.target.value)" />
		<template v-if="mode !== 'plain'">
			<div ref="host" class="editor__rich" />
		</template>
		<button
			v-if="mode === 'rich' && !readonly"
			type="button"
			class="editor__tools"
			:aria-pressed="tools"
			@click="toggleTools">
			<span aria-hidden="true">Aa</span>
			{{ t('cloudink', 'Formatting') }}
		</button>
	</div>
</template>

<script>
import { t } from '@nextcloud/l10n'
import { waitForTextEditor } from '../utils/textEditor.js'

// Remembered on this device
const TOOLS_KEY = 'cloudink:formatting'

/** Whether the formatting bar was last left open */
function readTools() {
	try {
		return window.localStorage.getItem(TOOLS_KEY) === 'on'
	} catch {
		return false
	}
}

export default {
	name: 'EntryEditor',

	props: {
		modelValue: {
			type: String,
			default: '',
		},

		autofocus: {
			type: Boolean,
			default: false,
		},

		readonly: {
			type: Boolean,
			default: false,
		},

		// Name of the text field for screen readers
		label: {
			type: String,
			default: '',
		},

		// Height at the bottom of the window that something lies over
		coveredBottom: {
			type: Number,
			default: 0,
		},
	},

	emits: ['update:modelValue'],

	data() {
		return {
			// 'loading' until we know whether Nextcloud Text is available
			mode: 'loading',
			inputId: 'cloudink-entry-text',
			tools: readTools(),
		}
	},

	computed: {
		fieldName() {
			return this.label || t('cloudink', 'Your entry')
		},
	},

	watch: {
		fieldName: 'nameField',
	},

	mounted() {
		// Nextcloud Text builds its field later and may rebuild it
		this.observer = new MutationObserver(() => {
			this.nameField()
			this.keepCursorClear()
		})
		this.observer.observe(this.$refs.host, { childList: true, subtree: true })
		this.create()
	},

	beforeUnmount() {
		this.gone = true
		this.observer?.disconnect()
		this.editor?.destroy()
		this.editor = null
	},

	methods: {
		async create() {
			const text = await waitForTextEditor()
			if (this.gone) {
				return
			}
			if (text) {
				try {
					// Not reactive on purpose: the editor is its own Vue app
					const editor = await text.createMarkdownContentEditor({
						el: this.$refs.host,
						content: this.modelValue,
						autofocus: false,
						readOnly: this.readonly,
						onUpdate: ({ markdown }) => this.onEditorUpdate(markdown),
					})
					if (this.gone) {
						editor.destroy()
						return
					}
					this.editor = editor
					this.mode = 'rich'
					if (this.autofocus) {
						this.$nextTick(() => this.focusEnd(true))
					}
					return
				} catch (e) {
					console.error('Cloudink: Nextcloud Text could not be started', e)
				}
			}
			this.mode = 'plain'
			if (this.autofocus) {
				this.$nextTick(() => this.focusEnd(true))
			}
		},

		toggleTools() {
			this.tools = !this.tools
			try {
				window.localStorage.setItem(TOOLS_KEY, this.tools ? 'on' : 'off')
			} catch {
				// Private windows may refuse; then it is only forgotten
			}
		},

		onEditorUpdate(markdown) {
			// Text reports its own normalisation while content is being set
			if (!this.readonly && !this.settingContent && !this.gone && markdown !== this.modelValue) {
				this.$emit('update:modelValue', markdown)
			}
		},

		/**
		 * Replace the whole text from outside (writing prompts).
		 *
		 * @param {string} content markdown
		 */
		setContent(content) {
			if (this.editor) {
				this.settingContent = true
				this.editor.setContent(content)
				this.settingContent = false
			}
			this.$nextTick(() => this.focusAnswer())
		},

		// After a writing prompt: put the cursor into the first empty answer
		focusAnswer() {
			const editor = this.editor && this.tiptap()
			let position = null
			editor?.state.doc.descendants((node, pos) => {
				if (position === null && node.type.name === 'listItem' && node.textContent === '') {
					// +1 into the list item, +1 into its paragraph
					position = pos + 2
				}
				return position === null
			})
			if (position === null) {
				this.focusEnd()
			} else {
				editor.commands.focus(position)
			}
		},

		// The editor scrolls to the cursor by its own rules and knows nothing of
		// CSS scroll padding, so it is told what lies over the bottom
		keepCursorClear() {
			const view = this.tiptap()?.view
			if (!this.coveredBottom || !view || view === this.clearedView) {
				return
			}
			this.clearedView = view
			const edge = { top: 5, right: 5, bottom: this.coveredBottom, left: 5 }
			view.setProps({ scrollThreshold: edge, scrollMargin: edge })
		},

		// Nextcloud Text gives its field no name of its own
		nameField() {
			const field = this.$refs.host?.querySelector('.ProseMirror')
			if (!field || field.getAttribute('aria-label') === this.fieldName) {
				return
			}
			field.setAttribute('aria-label', this.fieldName)
			if (this.readonly) {
				field.setAttribute('aria-readonly', 'true')
			}
		},

		tiptap() {
			return this.$refs.host?.querySelector('.ProseMirror')?.editor
		},

		/**
		 * @param {boolean} onlyIfIdle do not steal the focus from another field
		 */
		focusEnd(onlyIfIdle = false) {
			if (onlyIfIdle && document.activeElement !== document.body) {
				return
			}
			if (this.mode === 'plain') {
				const el = this.$refs.textarea
				el?.focus({ preventScroll: onlyIfIdle })
				el?.setSelectionRange(el.value.length, el.value.length)
				return
			}
			// On opening a day, stay at the top of the page even for a long text
			this.tiptap()?.commands.focus('end', { scrollIntoView: !onlyIfIdle })
		},
	},
}
</script>

<style scoped lang="scss">
.editor {
	position: relative;
}

.editor__plain {
	display: block;
	width: 100%;
	min-height: 320px;
	margin: 0;
	padding: 6px 0 12px;
	border: none;
	background: transparent;
	color: var(--j-text);
	font-family: var(--j-font-text);
	font-size: 17px;
	line-height: 1.75;
	resize: vertical;
	field-sizing: content;

	&:focus,
	&:focus-visible {
		outline: none;
		box-shadow: none;
	}

	&::placeholder {
		color: var(--j-text-faint);
		font-style: italic;
	}
}

// Nextcloud Text brings its own colours; map them to the Cloudink palette
.editor__rich {
	min-height: 320px;
	--color-main-background: var(--j-surface);
	--color-main-background-translucent: var(--j-surface);
	--color-main-background-rgb: var(--j-surface);
	--color-main-text: var(--j-text);
	--color-text-maxcontrast: var(--j-text-soft);
	--color-background-hover: var(--j-surface-soft);
	--color-background-dark: var(--j-surface-soft);
	--color-border: var(--j-border);
	--color-primary-element: var(--j-accent);
	--color-primary-element-light: var(--j-surface-soft);
	--color-primary-element-light-text: var(--j-accent-soft-text);
	--text-editor-max-width: 100%;
	color: var(--j-text);

	:deep(.editor),
	:deep(.text-menubar) {
		background: transparent;
	}

	:deep(.text-menubar) {
		position: static;
		margin-bottom: 4px;
		border-bottom: 1px solid var(--j-border);
	}

	:deep(.text-menubar__entries) {
		margin-inline: 0;
		justify-content: flex-start;
	}

	:deep(.text-editor__content) {
		max-width: 100%;
		margin: 0;
	}

	:deep(.ProseMirror) {
		min-height: 260px;
		padding: 8px 0 24px;
		font-family: var(--j-font-text);
		font-size: 17px;
		line-height: 1.75;
		color: var(--j-text);

		// the card around the editor already shows the focus
		&:focus,
		&:focus-visible {
			outline: none;
			box-shadow: none;
		}
	}

	:deep(.ProseMirror p.is-editor-empty:first-child::before),
	:deep(.ProseMirror [data-placeholder]::before) {
		color: var(--j-text-faint);
		font-style: italic;
	}
}

.editor--notools .editor__rich :deep(.text-menubar) {
	display: none;
}

.cloudink .editor__tools {
	display: flex;
	align-items: center;
	gap: 6px;
	min-height: 30px;
	margin: 0 0 0 auto;
	padding: 2px 10px;
	border: none;
	border-radius: 999px;
	background: transparent;
	box-shadow: none;
	color: var(--j-text-faint);
	font: inherit;
	font-size: 13px;
	cursor: pointer;

	&:hover {
		background: var(--j-surface-soft);
	}

	&[aria-pressed="true"] {
		background: var(--j-accent-soft);
		color: var(--j-accent-soft-text);
	}
}

.editor__text {
	margin: 8px 0 0;
	font-family: var(--j-font-text);
	font-size: 16px;
	line-height: 1.7;
	white-space: pre-wrap;
}

// Reading an old entry: as tall as its text, without tools
.editor--readonly .editor__rich {
	min-height: 0;

	:deep(.text-menubar),
	:deep(.text-readonly-bar) {
		display: none;
	}

	:deep(.ProseMirror) {
		min-height: 0;
		padding-bottom: 0;
	}
}
</style>
