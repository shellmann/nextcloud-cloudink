# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- A message says whether a change in the settings was saved
- A warning when you leave a day whose entry is not saved yet
- For a typed village or town up to three matching places are offered; choosing one sets map and weather; with the map switched on
- While typing a place, places from your own entries are offered

### Changed
- A village is named with its town, like "Smallby, Greatby"
- A new pin brings its own name; a typed name stays with the spot it was given for
- Messages appear at the bottom left, in the new accessible form from Nextcloud

### Fixed
- Inside a town, the name of a nearby village was given to the place
- A place name being typed was overwritten when the weather arrived
- No weather for a place that was only typed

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
