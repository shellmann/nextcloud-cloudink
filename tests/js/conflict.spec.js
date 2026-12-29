import { describe, expect, it, vi } from 'vitest'
import { DayEntry } from '../../src/utils/dayEntry.js'
import { combineEntries } from '../../src/utils/drafts.js'
import { describePlace } from '../../src/utils/places.js'
import { weatherThere } from '../../src/utils/weather.js'

const home = { name: 'Smallby', lat: 52.12345, lon: 13.54321 }
const elsewhere = { name: 'Smallby', lat: 48.5, lon: 9.25 }
const sunny = { code: 0, min: 1, max: 9 }
const rainy = { code: 61, min: 3, max: 4 }

describe('keeping both versions', () => {
	const note = ({ place }) => describePlace(place)

	it('notes where the other place of the same name is', () => {
		const both = combineEntries({ content: 'A', place: elsewhere }, { content: 'A', place: home }, note)

		expect(both.place).toEqual(home)
		expect(both.content).toBe('A\n\nSmallby (48.5, 9.25)')
	})

	it('notes a pin that is not confirmed yet', () => {
		expect(describePlace({ name: 'Greatby', pin: { lat: 48.5, lon: 9.25 } }))
			.toBe('Greatby (pin not confirmed yet: 48.5, 9.25)')
		expect(describePlace({ name: 'Greatby' })).toBe('Greatby')
		expect(describePlace({ lat: 48.5, lon: 9.25 })).toBe('48.5, 9.25')
	})
})

describe('the weather of the day shown', () => {
	function conflicted(theirs) {
		const day = new DayEntry({ uid: 'anna', wantsWeather: () => false, stored: vi.fn() })
		day.date = '2023-01-10'
		day.place = home
		day.knownWeather = weatherThere(home, sunny)
		day.conflict = theirs
		return day
	}

	it('goes along with the other version that is kept', () => {
		const day = conflicted({ date: '2023-01-10', version: 'b', place: elsewhere, weather: rainy })

		day.keepTheirs()

		expect(day.weather).toEqual(rainy)
	})

	it('is not the one of another place', () => {
		const day = conflicted({ date: '2023-01-10', version: 'b', place: elsewhere })

		day.keepTheirs()

		expect(day.weather).toBeNull()
		// A draft that puts the day elsewhere, or a day without a place
		for (const [place, weather] of [[elsewhere, null], [null, null], [home, sunny]]) {
			day.knownWeather = weatherThere(home, sunny)
			day.place = place
			expect(day.weather).toEqual(weather)
		}
	})
})
