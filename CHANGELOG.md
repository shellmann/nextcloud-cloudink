# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.3.1] - 2027-01-02

### Fixed
- No more integrity warning about missing files after installing from the app store: Nextcloud cut two long file names short when unpacking the 0.3.0 package

## [0.3.0] - 2027-01-01

### Added
- The built-in templates can be edited, removed and brought back, in Settings › Templates
- The questions of the day can be replaced by your own, one per line, in Settings › Question of the day
- The export holds your questions of the day; an import takes them over where you have none of your own
- After an update, a “What’s new” dialog names once what has changed

## [0.2.0] - 2026-12-29

### Added
- Settings › Privacy: who can read your entries, what is encrypted on the server (with what your administrator states, marked as not checked), what is kept in this browser and which services are asked, including the link previews of the editor
- Removing Cloudink's data from this browser, with a warning about what is not saved yet
- A short welcome tour for new users that goes from page to page and marks what each step is about; it can be opened again at any time
- Settings › About with the version, links to documentation, source code and problem reports, and credits
- An optional PIN lock, asked when Cloudink is opened and after a time without input. It hides the page; it is not encryption
- A message says whether a change in the settings was saved
- A warning when you leave a day whose entry is not saved yet
- Press Enter or “Search place” after typing a village or town to get up to three matching places; choosing one sets map and weather; with the map switched on. A failed search says so and can be tried again
- While typing a place, places from your own entries are offered
- An administrator can name other services for the map pictures and the place search; after such a change everybody is asked again before the map is shown
- The printed journal (PDF) has the activities, place and weather of a day

### Changed
- A village is named with its town, like "Smallby, Greatby"
- A new pin brings its own name; a typed name stays with the spot it was given for
- When a place with a pin gets another name, you are asked right below it whether the pin still fits; until you answer, the pin and its weather are kept but count neither for the map nor for the weather
- When a day was changed in two places, both versions are shown side by side, with what “Keep both” does
- The map says why it closes when it was switched off elsewhere
- Messages appear at the bottom left, in the new accessible form from Nextcloud
- Weeks and weekdays in the statistics start on the day your locale starts them
- Calendar events and photos are read through Nextcloud's public interfaces. In subscribed calendars and calendars of other servers, an event time that names no time zone is now read as UTC, so it can show at another hour or on the neighbouring day; in your own and shared calendars it is read in your time zone, as before
- The store description says that there is no end-to-end encryption and that links get previews

### Fixed
- "Memories did not answer" was shown to everyone who had not chosen a folder in Memories yet
- Inside a town, the name of a nearby village was given to the place
- A place name being typed was overwritten when the weather arrived
- No weather for a place that was only typed
- "Keep both" could drop one version of a day when its text was part of the other
- "Keep both" noted only the name of the other place, so a second place with the same name was lost
- Keeping the other version of a day showed the weather of the place you had before
- An import could leave out a text that differed only in blank lines, for example inside code
- A Markdown file without header lost line breaks at its start and end when imported
- A voice note that was discarded or already uploaded could be sent again when the browser could not delete it, and be stored twice
- A voice note you deleted could come back when the answer to its upload had got lost, also when the server stopped in the middle of the upload
- The ZIP export cut blank lines and spaces at the end of a text
- The log of a failed request for weather or place held the position or the typed name
- A failed request left what was sent, such as the text of an entry, in the browser console
- Requests for weather and place followed redirects, also away from https
- Keyboard focus was lost after entering a place; suggestions were not announced to screen readers
- Screen readers did not hear which days of the calendar have a photo
- The zoom buttons of the maps were English in every language
- Switching the map off did not reach tabs that were already open
- Opening the map by keyboard looked up the place under the pin without any movement

## [0.1.0] - 2026-12-22

First version, for Nextcloud 35. In English and German.

### Added
- One entry per day with mood, a word, activities, photos and voice notes; saved as you type, with drafts kept in
  the browser while the server cannot be reached
- Question of the day and your own writing prompts
- List, calendar, photo overview, search, "On this day", "One day a year", statistics and map
- Calendar events, films from MovieDB and photos from Memories or a folder of your choice next to the day
- Place and weather (off until switched on), daily reminder, focus mode
- Export and import as Markdown files
