// What a day is filled with from elsewhere in Nextcloud: the events of the
// user's calendars and the photos taken on the day. Part of run.mjs

/** A request to any path of Nextcloud, with the person's password */
function request(server, who, path, method, body, headers = {}) {
	return fetch(`${server}${path.split('/').map(encodeURIComponent).join('/')}`,
		{ method, body, headers: { Authorization: who.basic, ...headers } })
}

/**
 * @param {string} name what starts and ends the block
 * @param {string[]} lines its properties
 */
const component = (name, lines) => [`BEGIN:${name}`, ...lines, `END:${name}`]

const calendarObject = (...events) => component('VCALENDAR', [
	'VERSION:2.0',
	'PRODID:-//cloudink//tests//EN',
	...events.flatMap((lines) => component('VEVENT', ['DTSTAMP:20230101T000000Z', ...lines])),
]).join('\r\n')

const berlin = (name, time) => `${name};TZID=Europe/Berlin:${time}`

async function addCalendar(server, who, uri) {
	await request(server, who, `/remote.php/dav/calendars/${who.uid}/${uri}/`, 'MKCALENDAR')
}

async function addEvent(server, who, calendar, uid, ...events) {
	const response = await request(server, who, `/remote.php/dav/calendars/${who.uid}/${calendar}/${uid}.ics`, 'PUT',
		calendarObject(...events.map((lines) => [`UID:${uid}`, ...lines])), { 'Content-Type': 'text/calendar' })
	if (!response.ok) {
		throw new Error(`The event ${uid} was not stored: ${response.status}`)
	}
}

/** A link anyone can read, as a calendar feed is one */
async function publicLink(server, who, path) {
	const form = new FormData()
	form.set('path', path)
	form.set('shareType', '3')
	const response = await request(server, who, '/ocs/v2.php/apps/files_sharing/api/v1/shares', 'POST', form,
		{ 'OCS-APIRequest': 'true', Accept: 'application/json' })
	return (await response.json()).ocs.data.token
}

/** A subscribed calendar, filled right away instead of by the next cron run */
async function subscribe(server, occ, who, owner) {
	const feed = calendarObject(['UID:from-a-feed', 'SUMMARY:Feed', berlin('DTSTART', '20230615T180000'), berlin('DTEND', '20230615T190000')])
	await request(server, owner, `/remote.php/dav/files/${owner.uid}/feed.ics`, 'PUT', feed)
	const token = await publicLink(server, owner, '/feed.ics')
	occ(['config:system:set', 'allow_local_remote_servers', '--type', 'boolean', '--value', 'true'])
	// Within the container the web server listens on port 80
	const source = `http://localhost/index.php/s/${token}/download`
	await request(server, who, `/remote.php/dav/calendars/${who.uid}/feed/`, 'MKCOL', `<?xml version="1.0"?>
		<d:mkcol xmlns:d="DAV:" xmlns:cs="http://calendarserver.org/ns/"><d:set><d:prop>
			<d:resourcetype><d:collection/><cs:subscribed/></d:resourcetype>
			<d:displayname>Feed</d:displayname>
			<cs:source><d:href>${source}</d:href></cs:source>
		</d:prop></d:set></d:mkcol>`, { 'Content-Type': 'application/xml' })
	const jobs = JSON.parse(occ(['background-job:list', '--class', 'OCA\\DAV\\BackgroundJob\\RefreshWebcalJob', '--output', 'json']))
	for (const job of jobs) {
		occ(['background-job:execute', String(job.id), '--force-execute'])
	}
}

export async function calendarEvents({ server, occ, check }, a, b) {
	const date = '2023-06-15'
	occ(['user:setting', a.uid, 'core', 'timezone', 'Europe/Berlin'])
	await addCalendar(server, a, 'tests')
	const add = (uid, ...events) => addEvent(server, a, 'tests', uid, ...events)
	const timed = (summary, start, end, ...more) => [`SUMMARY:${summary}`, berlin('DTSTART', start), berlin('DTEND', end), ...more]
	const allDay = (summary, start, end) => [`SUMMARY:${summary}`, `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`]

	await add('dentist', timed('Dentist', '20230615T100000', '20230615T110000'))
	await add('holiday', allDay('Holiday', '20230615', '20230616'))
	await add('day-before', allDay('Day before', '20230614', '20230615'))
	await add('day-after', allDay('Day after', '20230616', '20230617'))
	await add('next-night', timed('After midnight', '20230616T003000', '20230616T013000'))
	await add('choir', timed('Choir', '20230601T140000', '20230601T150000', 'RRULE:FREQ=WEEKLY'))
	await add('run', timed('Run', '20230610T080000', '20230610T083000', 'RRULE:FREQ=DAILY;COUNT=10'),
		timed('Run, later', '20230615T093000', '20230615T100000', berlin('RECURRENCE-ID', '20230615T080000')))
	await add('left-out', timed('Left out', '20230614T070000', '20230614T071500', 'RRULE:FREQ=DAILY;COUNT=3', berlin('EXDATE', '20230615T070000')))
	await add('cancelled', timed('Cancelled', '20230615T120000', '20230615T130000', 'STATUS:CANCELLED'))
	await add('night-train', timed('Night train', '20230614T220000', '20230615T020000'))
	await add('therapy', timed('Therapy', '20230615T120000', '20230615T130000', 'CLASS:PRIVATE'))
	await add('call', ['SUMMARY:Call', 'DTSTART:20230615T150000Z', 'DURATION:PT1H'])
	// Without a zone a time means the same on every clock: in Berlin too
	const floating = (summary, start, end, ...more) => [`SUMMARY:${summary}`, `DTSTART:${start}`, `DTEND:${end}`, ...more]
	await add('floating-noon', floating('No zone', '20230615T110000', '20230615T113000'))
	await add('floating-late', floating('No zone, late', '20230615T233000', '20230615T235000'))
	await add('floating-early', floating('No zone, the day before', '20230614T233000', '20230614T235000'))
	await add('floating-weekly', floating('No zone, weekly', '20230601T070000', '20230601T073000', 'RRULE:FREQ=WEEKLY'))

	// The stored form is looked for by uid: many may sort before the wanted one
	for (let i = 0; i < 230; i++) {
		await add(`series-${String(i).padStart(4, '0')}`, timed('Long ago', '20220105T100000', '20220105T110000'))
	}
	await add('series-1', floating('No zone, behind many', '20230615T234500', '20230615T235900'))

	await addCalendar(server, b, 'ours')
	await addEvent(server, b, 'ours', 'team', timed('Team', '20230615T130000', '20230615T133000'))
	await addEvent(server, b, 'ours', 'private', timed('Their private', '20230615T150000', '20230615T160000', 'CLASS:PRIVATE'))
	await addEvent(server, b, 'ours', 'shared-floating', floating('Team without zone', '20230615T160000', '20230615T163000'))
	await addEvent(server, b, 'ours', 'busy', timed('Their confidential', '20230615T160000', '20230615T170000', 'CLASS:CONFIDENTIAL'))
	await request(server, b, `/remote.php/dav/calendars/${b.uid}/ours/`, 'POST', `<?xml version="1.0"?>
		<o:share xmlns:d="DAV:" xmlns:o="http://owncloud.org/ns"><o:set><d:href>principal:principals/users/${a.uid}</d:href></o:set></o:share>`,
	{ 'Content-Type': 'application/xml' })

	await subscribe(server, occ, a, b)

	const events = (await a.call(`/entries/${date}/day`)).data.events.map((event) => `${event.time ?? 'all day'} ${event.title}`)
	const expected = [
		'all day Holiday',
		'all day Night train',
		'07:00 No zone, weekly',
		'09:30 Run, later',
		'10:00 Dentist',
		'11:00 No zone',
		'12:00 Therapy',
		'13:00 Team',
		'14:00 Choir',
		'16:00 Team without zone',
		'17:00 Call',
		'18:00 Feed',
		'23:30 No zone, late',
		'23:45 No zone, behind many',
	]
	check('the day lists own, recurring, shared and subscribed events at their times, with and without a time zone', JSON.stringify(events) === JSON.stringify(expected), events)
}

/** A one pixel JPEG that says when it was taken, as a camera writes it */
function photo(taken) {
	const rest = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64').subarray(2)
	// TIFF header, a directory that points to the EXIF one, DateTimeOriginal
	const tiff = Buffer.alloc(64)
	tiff.write('II*\0', 0, 'latin1')
	tiff.writeUInt32LE(8, 4)
	const directory = (at, tag, type, count, value) => {
		tiff.writeUInt16LE(1, at)
		tiff.writeUInt16LE(tag, at + 2)
		tiff.writeUInt16LE(type, at + 4)
		tiff.writeUInt32LE(count, at + 6)
		tiff.writeUInt32LE(value, at + 10)
	}
	directory(8, 0x8769, 4, 1, 26)
	directory(26, 0x9003, 2, 20, 44)
	tiff.write(`${taken}\0`, 44, 'latin1')
	const exif = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
	const marker = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 0])
	marker.writeUInt16BE(exif.length + 2, 4)
	return Buffer.concat([marker, exif, rest])
}

export async function dayPhotos({ server, check }, a, b) {
	const date = '2023-06-15'
	const files = (who, path, method, body, headers) => request(server, who, `/remote.php/dav/files/${who.uid}${path}`, method, body, headers)
	const put = (who, path, taken) => files(who, path, 'PUT', photo(taken))

	await files(a, '/Photos-it', 'MKCOL')
	await files(a, '/Photos-it/sub', 'MKCOL')
	await put(a, '/Photos-it/night.jpg', '2023:06:15 00:30:00')
	for (let hour = 10; hour < 18; hour++) {
		await put(a, `/Photos-it/at-${hour}.jpg`, `2023:06:15 ${hour}:00:00`)
	}
	await put(a, '/Photos-it/sub/deep.jpg', '2023:06:15 20:00:00')
	await put(a, '/Photos-it/evening-before.jpg', '2023:06:14 23:30:00')
	await put(a, '/Photos-it/a-year-before.jpg', '2022:06:15 12:00:00')
	await put(a, '/not-in-the-folder.jpg', '2023:06:15 12:00:00')
	await files(a, '/Photos-it/note.txt', 'PUT', 'not a photo')

	// A folder somebody shared, moved into the photo folder
	await files(b, '/Trip', 'MKCOL')
	await put(b, '/Trip/from-a-friend.jpg', '2023:06:15 23:00:00')
	const form = new FormData()
	form.set('path', '/Trip')
	form.set('shareType', '0')
	form.set('shareWith', a.uid)
	await request(server, b, '/ocs/v2.php/apps/files_sharing/api/v1/shares', 'POST', form, { 'OCS-APIRequest': 'true' })
	await files(a, '/Trip', 'MOVE', undefined, { Destination: `${server}/remote.php/dav/files/${a.uid}/Photos-it/Trip` })

	await a.call('/settings', { method: 'PUT', json: { photoFolder: 'Photos-it' } })
	const of = async (query) => (await a.call(`/entries/${date}/day-photos${query}`)).data
	const names = (list) => (list ?? []).map((file) => file.name)
	const taken = ['night.jpg', ...Array.from({ length: 8 }, (_, i) => `at-${i + 10}.jpg`), 'deep.jpg', 'from-a-friend.jpg']

	const all = await of('?all=1')
	check('the photos of a day are those the camera dated so, in their order, also from a share',
		JSON.stringify(names(all.photos)) === JSON.stringify(taken) && all.more === 0, all)
	const few = await of('')
	check('at first only some of many are listed, with the number of the rest',
		JSON.stringify(names(few.photos)) === JSON.stringify(taken.slice(0, 8)) && few.more === taken.length - 8, few)

	const earlier = (await a.call('/entries/2024-06-15/photos')).data
	check('the same day of earlier years is found, newest first',
		JSON.stringify(earlier.map((day) => [day.date, day.photos.length, day.more])) === JSON.stringify([[date, 8, taken.length - 8], ['2022-06-15', 1, 0]]), earlier)
}
