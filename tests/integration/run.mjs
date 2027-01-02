// Checks against a Nextcloud of their own: an instance from the docker-compose.yml
// next to this file is set up empty, used with accounts made for the run, and
// removed again. An instance for development is not touched.
// Run: node tests/integration/run.mjs
// With --keep the instance stays, under a name and port of its own, so that no
// later run removes it.
// With --package <archive> it checks a release archive instead: unpacked as
// Nextcloud does it, whole, signed, and without a user of the build machine.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve as fullPath } from 'node:path'
import { fileURLToPath } from 'node:url'
import { calendarEvents, dayPhotos } from './sources.mjs'

// As the disk spells it: compose mounts this into a case-sensitive machine
const ROOT = realpathSync.native(fileURLToPath(new URL('../..', import.meta.url)))
const FILE = join(ROOT, 'tests/integration/docker-compose.yml')
const KEEP = process.argv.includes('--keep')
const at = process.argv.indexOf('--package')
const PACKAGE = at === -1 ? null : fullPath(process.argv[at + 1] ?? '')
// Its own name keeps containers and data apart from the development instance.
// Runs share one, so that each clears away what an aborted one left
const PROJECT = KEEP ? `cloudink-test-kept-${randomBytes(3).toString('hex')}` : 'cloudink-test'
const PORT = process.env.CLOUDINK_TEST_PORT ?? (KEEP ? await freePort() : '8082')
const SERVER = `http://localhost:${PORT}`
// Of the administrator and the database, made up for this run
const SECRET = randomBytes(24).toString('base64url')
const START_MS = 5 * 60 * 1000

const compose = spawnSync('docker', ['compose', 'version']).status === 0 ? ['docker', 'compose'] : ['docker-compose']

/** @return {Promise<string>} a port nothing listens on */
function freePort() {
	return new Promise((resolve) => {
		const server = createServer().listen(0, '127.0.0.1', () => {
			const { port } = server.address()
			server.close(() => resolve(String(port)))
		})
	})
}

/** A compose command for the test instance, and only for it */
function docker(args, env = {}) {
	return execFileSync(compose[0], [...compose.slice(1), '-p', PROJECT, '-f', FILE, ...args], {
		cwd: ROOT,
		env: { ...process.env, ...env, CLOUDINK_APP_DIR: ROOT, CLOUDINK_PORT: PORT, CLOUDINK_TEST_PASSWORD: SECRET },
		input: '',
		encoding: 'utf8',
		stdio: ['pipe', 'pipe', 'pipe'],
	})
}

function occ(args, env = {}) {
	const passed = Object.keys(env).flatMap((name) => ['-e', name])
	return docker(['exec', '-T', ...passed, '-u', 'www-data', 'nextcloud', 'php', 'occ', ...args], env)
}

/** A query in the database container; only for what no API tells */
function sql(query) {
	return docker(['exec', '-T', 'db', 'sh', '-c',
		'MYSQL_PWD="$MARIADB_PASSWORD" mariadb -N -u"$MARIADB_USER" "$MARIADB_DATABASE" -e "$1"', 'sh', query]).trim()
}

const remove = () => docker(['down', '--volumes', '--remove-orphans'])

/** An empty instance: so every run also installs the app and its tables anew */
async function start() {
	remove()
	docker(['up', '-d'])
	const until = Date.now() + START_MS
	while (!(await fetch(`${SERVER}/status.php`).then((r) => r.json()).catch(() => null))?.installed) {
		if (Date.now() > until) {
			throw new Error('The test instance did not come up')
		}
		await new Promise((resolve) => setTimeout(resolve, 2000))
	}
	occ(['app:enable', 'cloudink'])
}

let failures = 0
function check(name, ok, detail) {
	console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || detail === undefined ? '' : `: ${JSON.stringify(detail)}`}`)
	if (!ok) {
		failures++
	}
}

/** One signed in person: cookies, token and password */
async function account(uid, password) {
	const cookies = new Map()
	const basic = `Basic ${Buffer.from(`${uid}:${password}`).toString('base64')}`
	let token = ''

	async function raw(path, { method = 'GET', json, form, auth = basic } = {}) {
		const headers = {
			Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
			...(auth && { Authorization: auth }),
			...(token && { requesttoken: token }),
			...(json && { 'Content-Type': 'application/json' }),
		}
		const response = await fetch(`${SERVER}/index.php${path}`, {
			method,
			headers,
			body: json ? JSON.stringify(json) : form,
			redirect: 'manual',
		})
		for (const cookie of response.headers.getSetCookie()) {
			const [name, ...value] = cookie.split(';')[0].split('=')
			cookies.set(name, value.join('='))
		}
		return response
	}

	async function call(path, options) {
		const response = await raw(`/apps/cloudink/api${path}`, options)
		const data = await response.json().catch(() => null)
		return { status: response.status, data }
	}

	token = (await (await raw('/csrftoken')).json()).token
	return { uid, password, basic, raw, call }
}

const save = (who, date, entry) => who.call(`/entries/${date}`, { method: 'PUT', json: entry })
const read = async (who, date) => (await who.call(`/entries/${date}`)).data.entry

function upload(who, date, name, content, recording) {
	const form = new FormData()
	form.set('file', new Blob([content], { type: 'audio/webm' }), name)
	form.set('recording', recording)
	return who.call(`/entries/${date}/attachments`, { method: 'POST', form })
}

async function exportZip(who) {
	const response = await who.raw('/apps/cloudink/api/export/zip')
	return new Blob([await response.arrayBuffer()], { type: 'application/zip' })
}

function importZip(who, zip, mode) {
	const form = new FormData()
	form.set('file', zip, 'export.zip')
	form.set('mode', mode)
	return who.call('/import', { method: 'POST', form })
}

async function uploads(a) {
	const date = '2023-02-01'
	await save(a, date, { content: 'with a voice note' })
	const id = `${Date.now()}-it`
	const answers = await Promise.all(Array.from({ length: 6 }, () => upload(a, date, 'voice.webm', 'sound', id)))
	const stored = (await a.call(`/entries/${date}/attachments`)).data
	check('six uploads of one recording at once store one file', stored.length === 1, { stored: stored.length, answers: answers.map((r) => r.status) })
	check('none of them fails on the server', answers.every((r) => r.status === 200 || r.status === 400), answers.map((r) => r.status))

	await a.call(`/entries/${date}/attachments/${stored[0]?.id}`, { method: 'DELETE' })
	const again = await upload(a, date, 'voice.webm', 'sound', id)
	check('a resend after the file was deleted does not bring it back', again.status === 200 && again.data.length === 0, again)

	await diedUploads(a)
}

/** A request in the Files app's way, as a sync client makes it */
function dav(who, path, method, body) {
	return fetch(`${SERVER}/remote.php/dav/files/${who.uid}${path.split('/').map(encodeURIComponent).join('/')}`,
		{ method, body, headers: { Authorization: who.basic } })
}

const sha256 = (content) => createHash('sha256').update(content).digest('hex')
const day = async (who, date) => (await who.call(`/entries/${date}/attachments`)).data

/** The claim as a request leaves it that died after storing the file */
function died(who, id, content, fileId) {
	sql(`UPDATE oc_cloudink_recordings SET done = 0, claimed_at = 0, content_hash = '${sha256(content)}', file_id = ${fileId} WHERE user_id = '${who.uid}' AND recording_id = '${id}'`)
}

/** Upload, die, delete the file in some way, send again */
async function deletedAfterDeadUpload(who, date, way, remove) {
	await save(who, date, { content: 'with a voice note' })
	const id = `${Date.now()}-died`
	const content = `sound of ${date}`
	const [file] = (await upload(who, date, 'voice.webm', content, id)).data
	died(who, id, content, file.id)
	await remove(file)
	const again = await upload(who, date, 'voice.webm', content, id)
	check(`after a dead upload, a file deleted ${way} stays deleted`, again.status === 200 && again.data.length === 0, again)
}

async function diedUploads(a) {
	await deletedAfterDeadUpload(a, '2023-02-02', 'in Cloudink',
		(file) => a.call(`/entries/2023-02-02/attachments/${file.id}`, { method: 'DELETE' }))
	await deletedAfterDeadUpload(a, '2023-02-03', 'in Files or by a sync client',
		(file) => dav(a, file.path, 'DELETE'))
	await deletedAfterDeadUpload(a, '2023-02-04', 'with its whole folder',
		(file) => dav(a, file.path.slice(0, file.path.lastIndexOf('/')), 'DELETE'))

	// The upload stored nothing; a file with the same content lies elsewhere
	const content = 'the same sound'
	let id = `${Date.now()}-unsent`
	await save(a, '2023-02-06', { content: 'with a voice note' })
	sql(`INSERT INTO oc_cloudink_recordings (user_id, recording_id, claimed_at, done, content_hash) VALUES ('${a.uid}', '${id}', 0, 0, '${sha256(content)}')`)
	await dav(a, '/a copy.webm', 'PUT', content)
	await dav(a, '/a copy.webm', 'DELETE')
	let again = await upload(a, '2023-02-06', 'voice.webm', content, id)
	check('deleting another file with the same content does not lose an unsent recording',
		again.status === 200 && again.data.length === 1 && again.data[0].size === content.length, again)

	await keptAfterDeadUpload(a)
	await equalFileThatDay(a)
	await leftovers(a)
}

/** Nothing was deleted: the file the dead upload made counts, also elsewhere */
async function keptAfterDeadUpload(a) {
	for (const [date, where, stays] of [['2023-02-19', 'still there', 1], ['2023-02-20', 'moved away', 0]]) {
		await save(a, date, { content: 'with a voice note' })
		const id = `${Date.now()}-kept`
		const content = `kept sound of ${date}`
		const [file] = (await upload(a, date, 'voice.webm', content, id)).data
		died(a, id, content, file.id)
		if (stays === 0) {
			await fetch(`${SERVER}/remote.php/dav/files/${a.uid}${file.path.split('/').map(encodeURIComponent).join('/')}`, {
				method: 'MOVE',
				headers: { Authorization: a.basic, Destination: `${SERVER}/remote.php/dav/files/${a.uid}/moved%20${date}.webm` },
			})
		}
		const again = await upload(a, date, 'voice.webm', content, id)
		check(`after a dead upload, its file ${where} is not stored again`, again.status === 200 && again.data.length === stays && claimOf(a, id, 'done') === '1', again)
	}
}

/** A day with a file, so that others can be put into its folder */
async function dayWithFile(who, date) {
	await save(who, date, { content: 'with a voice note' })
	await upload(who, date, 'first.webm', 'another sound', `${Date.now()}-first`)
	return `/Cloudink/2023/${date}`
}

const claimOf = (who, id, column) => sql(`SELECT ${column} FROM oc_cloudink_recordings WHERE user_id = '${who.uid}' AND recording_id = '${id}'`)

async function equalFileThatDay(a) {
	const date = '2023-02-13'
	const content = 'an equal sound'
	const id = `${Date.now()}-equal`
	const folder = await dayWithFile(a, date)
	await dav(a, `${folder}/a copy.webm`, 'PUT', content)
	const files = (await upload(a, date, 'voice.webm', content, id)).data
	check('an equal file of that day is not taken for the recording', files.filter((file) => file.size === content.length).length === 2, files)

	const own = files.find((file) => file.name === 'voice.webm')
	died(a, id, content, own?.id)
	await dav(a, `${folder}/a copy.webm`, 'DELETE')
	check('and deleting it does not count for the recording', claimOf(a, id, 'done') === '0')
}

/**
 * Only the file an upload noted as its own is removed. A name and a start in
 * common do not tell whose a file is
 */
async function leftovers(a) {
	const content = 'the whole recording'
	const cases = [
		['an empty file it had noted is replaced by the recording', '2023-02-14', '', true, false],
		['a cut off file it had noted is replaced by the recording', '2023-02-15', content.slice(0, 7), true, false],
		['an empty file of its name that was not noted is kept', '2023-02-16', '', false, true],
		['a file of its name with its start that was not noted is kept', '2023-02-17', content.slice(0, 7), false, true],
		['its noted file with something else in it by now is kept', '2023-02-18', 'else', true, true],
	]
	const sizes = (list) => [...list].sort((x, y) => x - y).join()
	for (const [name, date, rest, noted, stays] of cases) {
		const folder = await dayWithFile(a, date)
		await dav(a, `${folder}/voice.webm`, 'PUT', rest)
		const file = (await day(a, date)).find((f) => f.name === 'voice.webm')
		const id = `${Date.now()}-left`
		sql(`INSERT INTO oc_cloudink_recordings (user_id, recording_id, claimed_at, done, content_hash, file_id) VALUES ('${a.uid}', '${id}', 0, 0, '${sha256(content)}', ${noted ? file.id : 'NULL'})`)
		const again = await upload(a, date, 'voice.webm', content, id)
		const expected = ['another sound'.length, content.length, ...(stays ? [rest.length] : [])]
		check(name, again.status === 200 && sizes(again.data.map((f) => f.size)) === sizes(expected), again)
	}
}

/** The voice notes go into a folder that belongs to someone else */
async function sharedFolder(owner, a) {
	const folder = `Shared by ${owner.uid}`
	await dav(owner, `/${folder}`, 'MKCOL')
	const form = new FormData()
	form.set('path', `/${folder}`)
	form.set('shareType', '0')
	form.set('shareWith', a.uid)
	form.set('permissions', '31')
	await fetch(`${SERVER}/ocs/v2.php/apps/files_sharing/api/v1/shares`,
		{ method: 'POST', body: form, headers: { Authorization: owner.basic, 'OCS-APIRequest': 'true' } })
	await a.call('/settings', { method: 'PUT', json: { attachmentFolder: folder } })

	let shared
	await deletedAfterDeadUpload(a, '2023-02-08', 'from a shared folder by its owner', (file) => {
		shared = file.path.startsWith(`/${folder}/`)
		return dav(owner, file.path, 'DELETE')
	})
	check('it did lie in the shared folder', shared === true)
	await deletedAfterDeadUpload(a, '2023-02-09', 'from a shared folder by who uploaded it',
		(file) => a.call(`/entries/2023-02-09/attachments/${file.id}`, { method: 'DELETE' }))
}

/** No room for the recording: nothing is left behind, and it arrives later */
async function fullStorage(who) {
	const date = '2023-02-12'
	await save(who, date, { content: 'with a voice note' })
	const props = await (await fetch(`${SERVER}/remote.php/dav/files/${who.uid}/`, {
		method: 'PROPFIND',
		headers: { Authorization: who.basic, Depth: '0' },
		body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:quota-used-bytes/></d:prop></d:propfind>',
	})).text()
	const used = Number(props.match(/quota-used-bytes>(\d+)</)[1])
	const content = 'y'.repeat(5000)
	const id = `${Date.now()}-full`
	occ(['user:setting', who.uid, 'files', 'quota', `${used + 100} B`])
	try {
		const full = await upload(who, date, 'voice.webm', content, id)
		check('a full storage refuses the recording and keeps no rest of it', full.status === 403 && (await day(who, date)).length === 0, full)
	} finally {
		occ(['user:setting', who.uid, 'files', 'quota', 'none'])
	}
	// The web server keeps settings for a few seconds
	await new Promise((resolve) => setTimeout(resolve, 4000))
	// Meanwhile a file of that name, which happens to begin like the recording
	await dav(who, `/Cloudink/2023/${date}/voice.webm`, 'PUT', content.slice(0, 100))
	const again = await upload(who, date, 'voice.webm', content, id)
	check('it arrives once there is room, and a file of its name stays',
		again.status === 200 && again.data.map((file) => file.size).sort((x, y) => x - y).join() === `100,${content.length}`, again)
}

async function roundTrip(a, b) {
	const days = {
		'2023-03-01': 'Text\n\n```\ncode\n\n\n\nafter blank lines\n```\n\nEnd',
		'2023-03-02': '    indented code\n\n\n    more of it\n\ntext',
		'2023-03-03': '<br />\n\nBegins with a blank line',
		'2023-03-04': '- [ ] open\n- [x] done\n\n> quoted  \n> with a break',
	}
	for (const [date, content] of Object.entries(days)) {
		await save(a, date, { content, mood: 4, moodWord: 'calm', place: { name: 'Smallby', lat: 50.12345, lon: 10.54321 } })
	}
	const before = await Promise.all(Object.keys(days).map((date) => read(a, date)))
	const zip = await exportZip(a)
	const imported = await importZip(b, zip, 'skip')
	check('the export of one account can be imported into another', imported.status === 200, imported)
	const fields = (entry) => entry && [entry.content, entry.mood, entry.moodWord, entry.place?.name, entry.place?.lat, entry.place?.lon]
	for (const [index, date] of Object.keys(days).entries()) {
		const copy = await read(b, date)
		check(`${date} arrives unchanged`, JSON.stringify(fields(copy)) === JSON.stringify(fields(before[index])), { from: fields(before[index]), to: fields(copy) })
	}

	await importZip(a, zip, 'append')
	for (const [index, date] of Object.keys(days).entries()) {
		const after = await read(a, date)
		check(`${date} is not added to itself`, after.content === before[index].content, { from: before[index].content, to: after.content })
	}
}

async function conflicts(a) {
	const date = '2023-04-01'
	const at = (lat) => ({ content: 'somewhere', place: { name: 'Smallby', pin: { lat, lon: 10 } } })
	const first = (await save(a, date, at(50))).data.entry
	const second = await save(a, date, { ...at(50.1), base: first.version })
	const stale = await save(a, date, { ...at(50.2), base: first.version })
	check('a change of the pin alone is a conflict for who has not seen it', second.status === 200 && stale.status === 409, [second.status, stale.status])
}

async function isolation(a, b) {
	const date = '2023-05-01'
	await save(a, date, { content: 'only mine' })
	check('another account sees nothing of it', (await read(b, date)) === null)
	const found = await b.call('/search', { method: 'POST', json: { query: 'only mine' } })
	check('nor finds it', found.status === 200 && !JSON.stringify(found.data).includes('only mine'), found)
}

async function lock(a, b) {
	const pin = String(randomInt(100000, 1000000))
	const wrong = pin === '000000' ? '111111' : '000000'
	const unlock = (who, value) => who.call('/lock/unlock', { method: 'POST', json: { pin: value } })

	const set = await a.call('/lock', { method: 'PUT', json: { pin, after: 5 } })
	check('a PIN can be set', set.status === 200 && set.data.enabled === true, set)
	check('it is not sent back', !JSON.stringify(set.data).includes(pin))
	const stored = sql(`SELECT configvalue FROM oc_preferences WHERE userid = '${a.uid}' AND appid = 'cloudink' AND configkey = 'lock_pin'`)
	check('it is not stored in plain text', stored !== '' && !stored.includes(pin))
	check('it is not asked of another account', (await b.call('/lock')).data.enabled === false)

	const answers = await Promise.all(Array.from({ length: 8 }, () => unlock(a, wrong)))
	const counted = answers.filter((r) => r.status === 403)
	check('eight wrong PINs at once get five attempts', counted.length === 4 && answers.filter((r) => r.status === 429).length === 4,
		answers.map((r) => [r.status, r.data?.left, r.data?.wait]))
	check('the right PIN has to wait too', (await unlock(a, pin)).status === 429)
	check('the PIN cannot be changed during the wait', (await a.call('/lock', { method: 'PUT', json: { pin: wrong, current: pin } })).status === 429)

	const reset = (auth) => a.call('/lock/reset', { method: 'POST', auth })
	const none = await reset(null)
	check('removing a forgotten PIN needs the password', none.status === 403, none)
	const bad = await reset(`Basic ${Buffer.from(`${a.uid}:not-the-password`).toString('base64')}`)
	check('and not a wrong one', bad.status !== 200 && (await a.call('/lock')).data?.enabled !== false, bad.status)
	const good = await reset(a.basic)
	check('with the password it is removed, and the wait with it', good.status === 200 && good.data.enabled === false, good)

	// What the README tells an administrator
	await a.call('/lock', { method: 'PUT', json: { pin, after: 5 } })
	try {
		occ(['user:setting', a.uid, 'cloudink', 'lock_pin', '--delete'])
	} catch (e) {
		console.log(e.stdout)
	}
	const after = await a.call('/lock')
	check('an administrator can remove it with occ', after.data.enabled === false, after)
}

/** What the page is told: whether to open the welcome tour, and the version */
async function pageState(who, name) {
	const html = await (await who.raw('/apps/cloudink/')).text()
	const value = html.match(new RegExp(`id="initial-state-cloudink-${name}" value="([^"]*)"`))?.[1]
	return value === undefined ? undefined : JSON.parse(Buffer.from(value, 'base64').toString())
}

async function welcomeTour(fresh, writer) {
	check('somebody new gets the welcome tour', (await pageState(fresh, 'tour')) === true)
	const seen = await fresh.call('/tour', { method: 'PUT' })
	check('but not again once it was closed', seen.status === 200 && (await pageState(fresh, 'tour')) === false, seen)
	check('nor does who has written already', (await pageState(writer, 'tour')) === false)
	check('the page knows the version of the app', /^\d+\.\d+\.\d+$/.test(await pageState(fresh, 'version')))

	const news = await pageState(fresh, 'whatsNew')
	check('nothing is news to somebody new', news.lastSeen === news.current, news)
	const used = await pageState(writer, 'whatsNew')
	check('who has used it before starts from the last release without the dialog', used.lastSeen === '0.2.0', used)
	const read = await writer.call('/whats-new', { method: 'PUT', json: { version: used.current } })
	check('what was read is remembered', read.status === 200 && (await pageState(writer, 'whatsNew')).lastSeen === used.current, read)
	const late = await writer.call('/whats-new', { method: 'PUT', json: { version: '0.2.0' } })
	check('a tab from before an update does not take that back', late.status === 200 && (await pageState(writer, 'whatsNew')).lastSeen === used.current, late)
	const beyond = await writer.call('/whats-new', { method: 'PUT', json: { version: '99.0.0' } })
	check('a version that is not installed cannot be marked as read', beyond.status === 400, beyond)
}

async function privacy(a) {
	const unknown = (await a.call('/privacy')).data
	check('unknown until the administrator says otherwise', Object.values(unknown.declared).every((state) => state === 'unknown'), unknown)
	check('says whether links get previews', typeof unknown.linkPreviews === 'boolean', unknown)
	try {
		occ(['config:app:set', 'cloudink', 'protection_disk', '--value', 'encrypted'])
		occ(['config:app:set', 'cloudink', 'protection_backups', '--value', 'yes please'])
		// The web server keeps app settings for a few seconds
		await new Promise((resolve) => setTimeout(resolve, 4000))
		const { declared } = (await a.call('/privacy')).data
		check('what the administrator states is shown, anything else is unknown',
			declared.disk === 'encrypted' && declared.backups === 'unknown' && declared.database === 'unknown', declared)
	} finally {
		occ(['config:app:delete', 'cloudink', 'protection_disk'])
		occ(['config:app:delete', 'cloudink', 'protection_backups'])
	}
}

/**
 * A release archive, unpacked with Nextcloud's own reader: it takes long file
 * names from GNU tar only (--format=gnutar) and cuts them short otherwise.
 */
function releaseArchive(archive) {
	const inside = '/tmp/package'
	const run = (...command) => docker(['exec', '-T', '-u', 'www-data', 'nextcloud', ...command])
	const lines = (text) => text.split('\n').filter(Boolean)
	run('mkdir', inside)
	docker(['cp', archive, `nextcloud:${inside}/app.tar.gz`])
	run('php', '-r', 'require "/var/www/html/lib/base.php";'
		+ ` exit((new \\OC\\Archive\\TAR("${inside}/app.tar.gz"))->extract("${inside}/out") ? 0 : 1);`)

	const listed = lines(execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' })).filter((name) => !name.endsWith('/'))
	const unpacked = new Set(lines(run('find', `${inside}/out`, '-type', 'f')).map((name) => name.slice(`${inside}/out/`.length)))
	const lost = listed.filter((name) => !unpacked.has(name))
	check('Nextcloud unpacks every file under its full name', listed.length > 0 && lost.length === 0, lost)

	try {
		occ(['integrity:check-app', `--path=${inside}/out/cloudink`, 'cloudink'])
		check('the files match their signature', true)
	} catch (e) {
		check('the files match their signature', false, e.stdout)
	}

	const owners = new Set(lines(run('tar', '-tvzf', `${inside}/app.tar.gz`)).map((line) => line.split(/\s+/)[1]))
	check('the archive names no user of the machine that built it', [...owners].join() === 'root/root', [...owners])
}

/** What the app does, with accounts made for the run */
async function behaviour() {
	const people = []
	for (const name of ['a', 'b', 'c', 'd', 'e']) {
		const uid = `cloudink-it-${name}`
		const password = randomBytes(24).toString('base64url')
		occ(['user:add', '--password-from-env', uid], { OC_PASS: password })
		people.push(await account(uid, password))
	}
	const [a, b, c, d, e] = people
	await uploads(a)
	await sharedFolder(c, d)
	await fullStorage(c)
	await roundTrip(a, b)
	await conflicts(a)
	await isolation(a, b)
	await lock(a, b)
	await privacy(a)
	await calendarEvents({ server: SERVER, occ, check }, a, b)
	await dayPhotos({ server: SERVER, check }, a, b)
	await welcomeTour(e, a)
}

console.log(`Setting up an empty Nextcloud on ${SERVER} ...`)
try {
	await start()
	if (PACKAGE) {
		releaseArchive(PACKAGE)
	} else {
		await behaviour()
	}
} finally {
	if (KEEP) {
		console.log(`The test instance stays on ${SERVER}, administrator admin with the password ${SECRET}`)
		console.log(`Remove it with: ${compose.join(' ')} -p ${PROJECT} -f tests/integration/docker-compose.yml down --volumes`)
	} else {
		remove()
	}
}
console.log(failures === 0 ? 'All checks passed' : `${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
