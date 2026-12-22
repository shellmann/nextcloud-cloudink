<template>
	<router-link class="row" :to="{ name: 'day', params: { date: day.date } }">
		<span class="row__date">
			<span class="row__weekday">{{ weekday }}</span>
			<span class="row__number">{{ Number(day.date.slice(8)) }}</span>
			<span v-if="month" class="row__month">{{ month }}</span>
		</span>
		<span class="row__text">
			<span v-if="day.title" class="row__heading">{{ day.title }}</span>
			<span v-if="day.excerpt" class="row__excerpt">{{ day.excerpt }}</span>
			<span v-if="day.mood || day.moodWord || day.place || day.recordings" class="row__meta">
				<span v-if="day.mood" class="row__mood">
					<component :is="moodIcon" :size="16" />
					<span class="row__dot" :class="`row__dot--${day.mood}`" />
					<span class="hidden-visually">{{ moodLabel }}</span>
				</span>
				<span v-if="day.moodWord">{{ day.moodWord }}</span>
				<span v-if="day.place">📍 {{ day.place }}</span>
				<span v-if="day.recordings">🎙 {{ n('cloudink', '%n voice note', '%n voice notes', day.recordings) }}</span>
			</span>
		</span>
		<span v-if="day.photos.length" class="row__photo">
			<img :src="thumb" alt="" loading="lazy">
			<span v-if="day.photos.length + day.more > 1" class="row__count">
				+{{ day.photos.length + day.more - 1 }}
			</span>
		</span>
	</router-link>
</template>

<script>
import { formatDate } from '../utils/dates.js'
import { previewUrl } from '../utils/journal.js'
import { moodByValue } from '../utils/mood.js'

export default {
	name: 'DayRow',

	props: {
		// A day as the journal lists it
		day: {
			type: Object,
			required: true,
		},

		// Also say month and year, where no heading does
		withMonth: {
			type: Boolean,
			default: false,
		},
	},

	computed: {
		weekday() {
			return formatDate(this.day.date, { weekday: 'short' })
		},

		month() {
			return this.withMonth ? formatDate(this.day.date, { month: 'short', year: 'numeric' }) : ''
		},

		moodIcon() {
			return moodByValue(this.day.mood)?.icon
		},

		moodLabel() {
			return moodByValue(this.day.mood)?.label() ?? ''
		},

		thumb() {
			return previewUrl(this.day.photos[0].id)
		},
	},
}
</script>

<style scoped lang="scss">
.row {
	display: flex;
	gap: 14px;
	align-items: flex-start;
	padding: 14px 16px;
	color: var(--j-text);
	text-decoration: none;

	&:hover {
		background: var(--j-surface-soft);
	}
}

.row__date {
	display: flex;
	flex: none;
	flex-direction: column;
	align-items: center;
	min-width: 36px;
}

.row__weekday {
	font-size: 12px;
	text-transform: uppercase;
	color: var(--j-text-faint);
}

.row__number {
	font-size: 22px;
	font-weight: 700;
	line-height: 1.2;
}

.row__month {
	font-size: 12px;
	white-space: nowrap;
	color: var(--j-text-faint);
}

.row__text {
	display: flex;
	flex: 1;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
	overflow-wrap: anywhere;
}

.row__heading {
	font-weight: 700;
}

.row__excerpt {
	display: -webkit-box;
	overflow: hidden;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	font-family: var(--j-font-text);
	font-size: 15px;
	line-height: 1.55;
	color: var(--j-text-soft);
}

.row__meta {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
	font-size: 13px;
	color: var(--j-text-faint);
}

.row__mood {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.row__dot {
	width: 8px;
	height: 8px;
	border-radius: 50%;

	@for $i from 1 through 5 {
		&--#{$i} {
			background: var(--j-mood-#{$i}-bg);
		}
	}
}

.row__photo {
	position: relative;
	flex: none;

	img {
		display: block;
		width: 76px;
		height: 76px;
		border-radius: 12px;
		object-fit: cover;
	}
}

.row__count {
	position: absolute;
	right: 4px;
	bottom: 4px;
	padding: 0 6px;
	border-radius: 999px;
	background: rgba(0, 0, 0, 0.65);
	color: #fff;
	font-size: 12px;
	font-weight: 700;
}
</style>
