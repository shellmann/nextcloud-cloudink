<template>
	<div class="otd-view">
		<header class="otd-view__header">
			<History :size="32" class="otd-view__icon" />
			<div>
				<h2 class="otd-view__title">
					{{ t('cloudink', 'On this day') }}
				</h2>
				<div class="otd-view__date">
					{{ dateText }}
				</div>
			</div>
		</header>
		<OnThisDayList :date="today" hideTitle />
	</div>
</template>

<script>
import History from 'vue-material-design-icons/History.vue'
import OnThisDayList from '../components/OnThisDayList.vue'
import { formatDate, todayIso } from '../utils/dates.js'

export default {
	name: 'OnThisDayView',
	components: { History, OnThisDayList },

	data() {
		return {
			today: todayIso(),
		}
	},

	computed: {
		dateText() {
			return formatDate(this.today, { day: 'numeric', month: 'long' })
		},
	},
}
</script>

<style scoped lang="scss">
.otd-view {
	max-width: 720px;
	margin: 0 auto;
	padding: 32px 24px 48px;
}

.otd-view__header {
	display: flex;
	align-items: center;
	gap: 14px;
	margin-bottom: 24px;
	padding-inline-start: 44px;
}

.otd-view__icon {
	color: var(--j-text-soft);
}

.otd-view__title {
	margin: 0;
	font-size: 26px;
	font-weight: 700;
	color: var(--j-text);
}

.otd-view__date {
	color: var(--j-text-soft);
}
</style>
