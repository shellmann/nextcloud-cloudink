<img src="img/logo.svg" alt="" width="128">

# Cloudink – your journal in Nextcloud

[![License](https://img.shields.io/github/license/shellmann/nextcloud-cloudink)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/shellmann/nextcloud-cloudink/ci.yml?branch=main&label=ci)](https://github.com/shellmann/nextcloud-cloudink/actions/workflows/ci.yml)

[Deutsche Fassung](README.de.md)

![Cloudink's page for today: mood, entry, calendar events and earlier years](screenshots/today.png)

| Journal | Calendar |
| --- | --- |
| ![Journal](screenshots/journal.png) | ![Calendar](screenshots/calendar.png) |

| Statistics | Map |
| --- | --- |
| ![Statistics](screenshots/statistics.png) | ![Map](screenshots/map.png) |

See also [One day a year](screenshots/one-day-a-year.png) and [the welcome tour](screenshots/tour.png). The screenshots show invented data.

One entry per day, mood from 1 to 5 with one word, a question of the day, writing prompts, a list
of entries, a calendar with photos, a photo overview, search, "On this day",
["One day a year"](https://openlibrary.org/isbn/9781933372228) (after Christa Wolf), a mood curve
and statistics, a daily reminder, export and import, a focus mode and settings. Also activities,
your own writing prompts and questions of the day, photos and voice notes for a day,
[calendar](https://apps.nextcloud.com/apps/calendar) events and what you watched according to
[MovieDB](https://apps.nextcloud.com/apps/moviedb), and, if you want, place, weather and a map.
You write with the editor of Nextcloud Text (Markdown); without the Text app there is a plain text
field. Nextcloud fetches link previews from the linked page when needed.
Cheerful design on a neutral ground with raspberry coral and sunny yellow (light and dark),
fonts included.

**External requests** happen only if you switch them on (off at first): your server looks up the
weather at open-meteo.com (coordinates rounded to two decimals, plus the date), and your browser
loads the map images from openstreetmap.org. With the map on, the server also asks there for the
village or district (position rounded to about 100 m), and where a place is whose name you type.

### Other map and search services

Map pictures and place names come from the free services of OpenStreetMap. An administrator can
name others, also ones run at home, without waiting for an update:

```bash
occ config:app:set cloudink nominatim_url --value=https://nominatim.example.org
occ config:app:set cloudink tile_url --value='https://tiles.example.org/{z}/{x}/{y}.png'
occ config:app:set cloudink tile_attribution --value='Map pictures by Example'
```

`nominatim_url` is the base address of a [Nominatim](https://nominatim.org) service. Both addresses
have to use https and have to answer directly: redirects are not followed. An address that is not valid switches the map off; OpenStreetMap is not asked
instead. After a change of the service, everybody is asked again before the map is shown. A search
service in your own network needs `allow_local_remote_servers` in Nextcloud's `config.php`.
`occ config:app:delete cloudink <key>` goes back to OpenStreetMap.

Only the latest Nextcloud version is supported (currently 35).

## Privacy and PIN lock

Entries are **not end-to-end encrypted**: the server and whoever administers it can read them.
Settings › Privacy says so and shows whether Nextcloud's file encryption is on, which is about files,
not about the database. For disk, database and backups it says "Unknown" until you, as
administrator, state it. Cloudink does not check what you state:

```bash
occ config:app:set cloudink protection_disk --value=encrypted
occ config:app:set cloudink protection_database --value=not-encrypted
occ config:app:set cloudink protection_backups --value=encrypted
```

With the editor of Nextcloud Text, your server fetches a linked page to show a preview of it, for a
link on a line of its own and when you click a link.
Cloudink has no switch for this; `occ config:system:set reference_opengraph --value=false --type=boolean`
turns the previews of web pages off for the whole server.

Each user can switch on a **PIN lock** there (4 to 12 digits). It covers the page when Cloudink is
opened and after 1 to 60 minutes without input. It encrypts nothing and protects no data from the
server, its administrators or anyone with technical access; photos and voice notes stay visible in
Files. Only a hash of the PIN is stored, and the server counts the attempts. A forgotten PIN is removed
with the Nextcloud password on the lock screen, or by the administrator:

```bash
occ user:setting <user> cloudink lock_pin --delete
```

Text that is not saved yet and voice notes that are not uploaded yet are kept in the browser.
Signing out of Nextcloud normally removes them.

## Languages

English (the source texts) and German. There is no language setting in Cloudink: it follows the
Nextcloud settings under "Personal info". "Language" decides the texts, "Locale" the date formats,
numbers and first day of the week. Someone with another language sees English, or German if their
browser asks for German. Formal German ("Deutsch (Förmlich: Sie)") shows German too, though it says
"du". Your own prompts, questions, activities and entries stay as you wrote them.

To add a language, create `l10n/<code>-source.json` next to the German one and add its plural rule
to `l10n/build-l10n.js`.

## Installation

Cloudink is in the [Nextcloud app store](https://apps.nextcloud.com/apps/cloudink): open **Apps** in
Nextcloud and search for it, or run `occ app:install cloudink`. It needs Nextcloud 35 and PHP 8.3 or
newer.

To install it from source instead you also need Node.js 26 to build.

```bash
git clone https://github.com/shellmann/nextcloud-cloudink.git cloudink   # inside your apps directory
cd cloudink
npm ci
npm run build           # translations + bundle into js/
```

Then enable the app: `occ app:enable cloudink`.

After updating by hand run `occ upgrade`, then restart PHP or the web server (with Docker: the
container). Until then Nextcloud may still run the old code and answer new addresses with 404.

## Development

Run a Nextcloud 35 with this folder in its apps directory as `cloudink`. After adding routes restart
PHP, otherwise Nextcloud answers 404. After frontend changes run `npm run build` (or `npm run watch`).
Nextcloud adds no build version to the script, so reload the page without cache.

## Reminder

A background job (`ReminderJob`) sends the daily notification. The server needs the system cron for
it (every 5 minutes); with "AJAX" it only arrives while somebody uses Nextcloud. To test:
`occ background-job:list`, then `occ background-job:execute <id> --force-execute`.

## Photos

Photos appear next to the day they were taken on (under "Also on this day") and, in later years,
under "On this day". There are two sources, chosen in the settings:

- **[Memories](https://apps.nextcloud.com/apps/memories)**, if installed (the default). The browser
  asks Memories itself (`/apps/memories/api/days/{days}`); Cloudink reads no tables. Memories uses
  this address for its own interface and does not promise it. If Memories does not answer (also when
  no photo folder is set up in it) or answers differently than expected, the folder search takes over
  and a note says so. Cloudink first asks for the list of days, then for at most 50 files per year.
  List, calendar and photo overview ask for ten journal days at a time and only show days that have
  an entry or an attachment.
- **A folder you choose.** The date a photo was taken comes from the Photos app of Nextcloud; without
  it the list stays empty. For pictures that were there before the Photos app:
  `occ files:scan --all --generate-metadata`.

There is deliberately no link to a single day in Memories: `#day/…` mostly did not jump to the day in
11.1.5. The link goes to Memories' own "On this day" page.

## Attachments, calendar, MovieDB, place

- Photos and voice notes are ordinary files in `Cloudink/YYYY/YYYY-MM-DD/` (the folder can be
  changed). Deleted files go to the trash bin. A day with attachments only does not count as a
  written day. After changing the folder, older files stay where they are and are still shown.
- A voice note stays in the browser (IndexedDB) after recording until the server has it.
- The browser allows recording and locating only over https (or on localhost).
- Calendar events come from Nextcloud's public calendar interfaces (`lib/Day/CalendarDay.php`): own
  and shared calendars, subscriptions and calendars shared from other servers. **Limitation:** in
  subscribed calendars and calendars of other servers, a time stored without a time zone is read as
  UTC, so it can show at another hour or on the neighbouring day.
- MovieDB: the browser asks the app itself (`GET /apps/moviedb/api/watched/{date}`, MovieDB 1.16 or
  newer). Cloudink reads no tables of other apps. With older versions no films appear.

## Export and import

"Download as Markdown (ZIP)" gives one file per day (`2026/2026-12-21.md`; date, mood, activities,
place and weather in the header) and a `settings.json` with activities, your own writing prompts and your own questions of the day.
Attachments are not included, they already are files in your Nextcloud. For a PDF use the print
dialog of the browser.

The import reads the same ZIP file (also Markdown files without a header if they are named after the
date; their text is taken as it is), at most 20 MB. It shows a preview first and never overwrites or deletes anything: existing days
stay as they are, or get the imported text below.

## Checks

```bash
npm run lint
npm test                # Vitest
npm run test:php        # PHP checks, no Nextcloud needed
node tests/integration/run.mjs   # needs Docker: sets up an empty Nextcloud of its own on port 8082
```

Before a release, check the signed archive itself, unpacked the way Nextcloud installs it:

```bash
node tests/integration/run.mjs --package cloudink-x.y.z.tar.gz
```

Build it with `tar --format=gnutar --uid 0 --gid 0 --uname root --gname root` (macOS tar), so that long
file names survive and no local user name ends up in the archive.

## Structure

- `lib/` – PHP: table `cloudink_entries`, `EntryService` (saving, streak, on this day), `PhotoService`,
  `AttachmentService`, `WeatherService`, `ImportService`, `Day/` (calendar, MovieDB), REST controllers
- `src/` – Vue 3, Pinia, Vue Router; the views are today/day, calendar, on this day, one day a year,
  statistics, map, search and settings; the calculations are pure functions in `src/utils/stats.js`
- `l10n/de-source.json` – German texts; `npm run l10n` writes `de.*` and `de_DE.*`

## License

AGPL-3.0-or-later, see [LICENSE](LICENSE). The logo is based on the Nextcloud logo, see [NOTICE](NOTICE).
