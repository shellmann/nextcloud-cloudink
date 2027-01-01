<?php

// Plain-PHP checks for the pure functions of EntryService (no Nextcloud needed).
// Run: php tests/php/run.php

declare(strict_types=1);

require __DIR__ . '/stubs.php';
require __DIR__ . '/../../lib/Service/InvalidInputException.php';
require __DIR__ . '/../../lib/Service/EntryService.php';
require __DIR__ . '/../../lib/Text/Markdown.php';
require __DIR__ . '/../../lib/Reminder/Schedule.php';
require __DIR__ . '/../../lib/Reminder/Anniversary.php';
require __DIR__ . '/../../lib/Photos/PhotoDay.php';
require __DIR__ . '/../../lib/Export/MarkdownFile.php';
require __DIR__ . '/../../lib/Service/Lists.php';
require __DIR__ . '/../../lib/Service/ConflictException.php';
require __DIR__ . '/../../lib/Service/ImportService.php';
require __DIR__ . '/../../lib/Service/AttachmentService.php';
require __DIR__ . '/../../lib/Service/SettingsService.php';
require __DIR__ . '/../../lib/Service/WeatherService.php';
require __DIR__ . '/../../lib/Service/JournalService.php';
require __DIR__ . '/../../lib/Service/PlaceNameService.php';
require __DIR__ . '/../../lib/Service/ServiceAddresses.php';
require __DIR__ . '/../../lib/Service/Claim.php';
require __DIR__ . '/../../lib/Service/ClaimState.php';
require __DIR__ . '/../../lib/Service/ReceivedRecordings.php';
require __DIR__ . '/../../lib/Db/Entry.php';
require __DIR__ . '/../../lib/Db/UserLock.php';
require __DIR__ . '/../../lib/Service/WrongPinException.php';
require __DIR__ . '/../../lib/Service/LockService.php';
require __DIR__ . '/../../lib/Service/ProtectionService.php';
require __DIR__ . '/../../lib/Db/EntryMapper.php';
require __DIR__ . '/../../lib/Service/WhatsNewService.php';
require __DIR__ . '/fakes.php';

use OCA\Cloudink\Db\Entry;
use OCA\Cloudink\Export\MarkdownFile;
use OCA\Cloudink\Photos\PhotoDay;
use OCA\Cloudink\Reminder\Anniversary;
use OCA\Cloudink\Reminder\Schedule;
use OCA\Cloudink\Service\AttachmentService;
use OCA\Cloudink\Service\ClaimState;
use OCA\Cloudink\Service\EntryService;
use OCA\Cloudink\Service\ImportService;
use OCA\Cloudink\Service\InvalidInputException;
use OCA\Cloudink\Service\JournalService;
use OCA\Cloudink\Service\LockService;
use OCA\Cloudink\Service\ProtectionService;
use OCA\Cloudink\Service\WhatsNewService;
use OCA\Cloudink\Service\WrongPinException;
use OCA\Cloudink\Service\PlaceNameService;
use OCA\Cloudink\Service\ReceivedRecordings;
use OCA\Cloudink\Service\ServiceAddresses;
use OCA\Cloudink\Service\Lists;
use OCA\Cloudink\Service\SettingsService;
use OCA\Cloudink\Service\WeatherService;
use OCA\Cloudink\Text\Markdown;

$failures = 0;
function check(string $name, bool $ok): void {
	global $failures;
	echo ($ok ? 'ok   ' : 'FAIL ') . $name . PHP_EOL;
	if (!$ok) {
		$failures++;
	}
}
function throws(callable $fn): bool {
	try {
		$fn();
		return false;
	} catch (InvalidInputException) {
		return true;
	}
}

check('streak counts today and earlier days', EntryService::streak(['2026-12-21', '2026-12-20', '2026-12-19', '2026-12-17'], '2026-12-21') === 3);
check('streak survives an empty today', EntryService::streak(['2026-12-20', '2026-12-19'], '2026-12-21') === 2);
check('streak is 0 after a gap', EntryService::streak(['2026-12-18'], '2026-12-21') === 0);
check('streak crosses a year end', EntryService::streak(['2027-01-01', '2026-12-31'], '2027-01-01') === 2);
check('longest streak finds a run in the past', EntryService::longestStreak(['2026-12-21', '2026-12-10', '2026-12-09', '2026-12-08', '2026-12-01']) === 3);
check('longest streak crosses a year end', EntryService::longestStreak(['2027-01-01', '2026-12-31']) === 2);
check('longest streak of nothing is 0', EntryService::longestStreak([]) === 0);
$page = JournalService::pick(['2026-12-20', '2026-12-18'], ['2026-12-19', '2026-12-18', '2026-12-25'], '2026-12-21', 2);
check('journal page merges entries and files, newest first', $page['dates'] === ['2026-12-20', '2026-12-19']);
check('journal page points to the next one', $page['next'] === '2026-12-19');
check('last journal page has no next', JournalService::pick(['2026-12-20'], [], '', 2)['next'] === null);
check('a short first line is the title', Markdown::titleAndExcerpt("## At the lake\n\nWe swam **far**.") === ['title' => 'At the lake', 'excerpt' => 'We swam far.']);
check('a single line is no title', Markdown::titleAndExcerpt('Just a line.') === ['title' => '', 'excerpt' => 'Just a line.']);
check('a long first paragraph is no title', Markdown::titleAndExcerpt(str_repeat('word ', 30) . "\nmore")['title'] === '');
check('a village is named with its town, without the street', PlaceNameService::read('{"address":{"road":"Main St","village":"Smallby","municipality":"Greatby"}}') === 'Smallby, Greatby');
check('a village that is its own municipality is named once', PlaceNameService::read('{"address":{"village":"Smallby","municipality":"Smallby","county":"Far County"}}') === 'Smallby');
check('the county only names a place without anything else', PlaceNameService::read('{"address":{"county":"Far County"}}') === 'Far County');
$hit = static fn (string $name, float $lat, float $lon, array $address = []) => ['name' => $name, 'lat' => (string)$lat, 'lon' => (string)$lon, 'address' => $address];
$hits = json_encode([
	$hit('Newton', 56.5, -3.5, ['county' => 'Far County', 'country' => 'Farland']),
	$hit('Newton', 60.0, 5.0),
	$hit('Newton', 61.0, 5.0),
	$hit('Newton', 50.12, 10.02, ['municipality' => 'Greatby', 'state' => 'State', 'country' => 'Land']),
	$hit('Newton', 50.13, 10.03),
]);
$near = PlaceNameService::matches($hits, [50.0, 10.0]);
check('at most three places are offered', count($near) === 3);
check('a place close by comes first, with its town and region', $near[0] === ['lat' => 50.12, 'lon' => 10.02, 'name' => 'Newton, Greatby', 'detail' => 'State, Land']);
check('one place known twice is offered once', $near[1]['lat'] === 56.5 && $near[1]['detail'] === 'Far County, Farland');
check('without a position the order of the service stays', PlaceNameService::matches($hits, null)[0]['lat'] === 56.5);
check('an error is not an empty result', PlaceNameService::isResultList('[]') && !PlaceNameService::isResultList('{"error":"x"}') && !PlaceNameService::isResultList('<html>') && !PlaceNameService::isResultList(''));
check('an answer without results offers nothing', PlaceNameService::matches('{"error":"x"}', null) === [] && PlaceNameService::matches('[]', [50.0, 10.0]) === []);
check('a search service is named by its address, without the last slash', ServiceAddresses::cleanSearch(' https://geo.example.org:8443/nominatim/ ') === 'https://geo.example.org:8443/nominatim');
check('a search address with a question or without https is refused', ServiceAddresses::cleanSearch('https://geo.example.org/?key=1') === null && ServiceAddresses::cleanSearch('http://geo.example.org') === null && ServiceAddresses::cleanSearch('file:///etc/passwd') === null && ServiceAddresses::cleanSearch('') === null);
check('a map address needs https and the place of the picture', ServiceAddresses::cleanTiles('https://maps.example.org/{z}/{x}/{y}.png?key=a1') !== null && ServiceAddresses::cleanTiles('http://maps.example.org/{z}/{x}/{y}.png') === null && ServiceAddresses::cleanTiles('https://maps.example.org/{z}/{x}.png') === null);
check('a map address with anything else to fill in is refused', ServiceAddresses::cleanTiles('https://{s}.example.org/{z}/{x}/{y}.png') === null && ServiceAddresses::cleanTiles('https://maps.example.org/{z}/{x}/{y}{r}.png') === null);
$osm = ServiceAddresses::identify('https://tile.openstreetmap.org/{z}/{x}/{y}.png', 'https://nominatim.openstreetmap.org');
$own = ServiceAddresses::identify('https://maps.example.org/{z}/{x}/{y}.png', 'https://geo.example.org/a');
check('two services on one host are told apart', $own !== ServiceAddresses::identify('https://maps.example.org/{z}/{x}/{y}.png', 'https://geo.example.org/b'));
check('an agreement from before the services could be chosen means OpenStreetMap', ServiceAddresses::agreed('', $osm) && !ServiceAddresses::agreed('', $own));
check('an agreement holds only for the services it was given for', ServiceAddresses::agreed($own, $own) && !ServiceAddresses::agreed($osm, $own) && !ServiceAddresses::agreed($own, ''));
$on = ['map' => true];
check('the map is off for other services until agreed to again', SettingsService::withConsent($on, $osm, $own) === ['map' => false, 'mapAvailable' => true, 'mapServices' => $own, 'mapChanged' => true]);
check('the map is on for the services agreed to', SettingsService::withConsent($on, $own, $own) === ['map' => true, 'mapAvailable' => true, 'mapServices' => $own, 'mapChanged' => false]);
check('without valid addresses there is no map and nothing to agree to', SettingsService::withConsent($on, $osm, '') === ['map' => false, 'mapAvailable' => false, 'mapServices' => '', 'mapChanged' => false]);
check('the browser is allowed only the host of the map', ServiceAddresses::origin('https://maps.example.org:8443/a/{z}/{x}/{y}.png') === 'https://maps.example.org:8443');
check('OpenStreetMap is called by its name, others by their host', ServiceAddresses::name('https://tile.openstreetmap.org/{z}') === 'openstreetmap.org' && ServiceAddresses::name('https://maps.example.org/{z}') === 'maps.example.org' && ServiceAddresses::name('https://notopenstreetmap.org/') === 'notopenstreetmap.org');
check('where a name came from is kept', EntryService::cleanPlace(['lat' => 1, 'lon' => 2, 'name' => 'x', 'auto' => true])['auto'] === true);
check('an empty place keeps no flag', EntryService::cleanPlace(['name' => '', 'auto' => false]) === []);
check('valid date passes', EntryService::validDate('2028-02-29') === '2028-02-29');
check('impossible date fails', throws(fn () => EntryService::validDate('2026-02-30')));
check('malformed date fails', throws(fn () => EntryService::validDate('2026-12-21x')));
check('mood 0 fails', throws(fn () => EntryService::validMood(0)));
check('mood 6 fails', throws(fn () => EntryService::validMood(6)));
check('mood null passes', EntryService::validMood(null) === null);
check('blank content becomes null', EntryService::cleanContent("  \n\t ") === null);
check('control characters are removed, line breaks kept', EntryService::cleanContent("a\x00b\nc") === "ab\nc");
check('too long content fails', throws(fn () => EntryService::cleanContent(str_repeat('x', EntryService::MAX_CONTENT_LENGTH + 1))));
check('mood word is trimmed and cut', EntryService::cleanMoodWord('  ' . str_repeat('ä', 50) . ' ') === str_repeat('ä', 40));
check('empty mood word becomes null', EntryService::cleanMoodWord('   ') === null);

check('markdown marks are removed', Markdown::toPlain("# Title\n\n**Question?**\n\n- one\n- \n\n[Link](https://example.com) and _soft_ ==bright== __below__") === 'Title Question? one Link and soft bright below');
check('escaped characters and snake_case stay', Markdown::toPlain('2\\*3 snake_case \\_x\\_') === '2*3 snake_case _x_');
check('tasks and tables become words', Markdown::toPlain("- [x] Tea\n\n| A | B |\n| --- | --- |\n| c | d |") === 'Tea A B c d');
check('excerpt shows the match', str_contains(Markdown::excerptAround(str_repeat('word ', 100) . 'Lemon ' . str_repeat('end ', 100), ['lemon'], 60), 'Lemon'));
check('short text is not cut', Markdown::excerptAround('Tea with lemon', ['tea']) === 'Tea with lemon');
check('one character is no search', EntryService::searchWords(' a ') === []);
check('search words are split and unique', EntryService::searchWords("  Tea  Lemon Tea ") === ['Tea', 'Lemon']);
check('too long search fails', throws(fn () => EntryService::searchWords(str_repeat('x', 101))));

$at = static fn (string $t) => new DateTimeImmutable($t, new DateTimeZone('Europe/Berlin'));
check('reminder is due from its time on', Schedule::dueDay($at('2026-12-21 20:00'), '20:00', '2026-12-20') === '2026-12-21');
check('nothing before the time', Schedule::dueDay($at('2026-12-21 19:59'), '20:00', '2026-12-20') === null);
check('only once a day', Schedule::dueDay($at('2026-12-21 20:05'), '20:00', '2026-12-21') === null);
check('a late cron run still sends', Schedule::dueDay($at('2026-12-22 00:02'), '23:58', '2026-12-20') === '2026-12-21');
check('a very late one is dropped', Schedule::dueDay($at('2026-12-21 15:00'), '08:00', '') === null);
check('times are checked', Schedule::isValidTime('07:05') && !Schedule::isValidTime('24:00') && !Schedule::isValidTime('7:05') && !Schedule::isValidTime("07:05\n"));

check('days of the year are checked', Anniversary::isValid('09-27') && Anniversary::isValid('02-29') && !Anniversary::isValid('02-30') && !Anniversary::isValid('13-01') && !Anniversary::isValid('9-27') && !Anniversary::isValid("09-27\n"));

check('the camera clock decides the day of a photo', PhotoDay::of('2025:12:21 00:30:00', gmmktime(23, 30, 0, 12, 20, 2025)) === '2025-12-21');
check('without EXIF the timestamp decides', PhotoDay::of(null, gmmktime(12, 0, 0, 12, 20, 2025)) === '2025-12-20' && PhotoDay::of('0000:00:00 00:00:00', 0) === '1970-01-01');
check('earlier years of a day', PhotoDay::earlierYears('2026-12-21', 2) === ['2025-12-21', '2024-12-21']);
check('29 February only in leap years', PhotoDay::earlierYears('2028-02-29', 8) === ['2024-02-29', '2020-02-29']);
check('markdown export path', MarkdownFile::path('2026-12-21') === '2026/2026-12-21.md');
check('markdown export has mood and text', MarkdownFile::content('2026-12-21', 5, 'calm "so"', "Text") === "---\ndate: 2026-12-21\nmood: 5\nmood_word: \"calm \\\"so\\\"\"\n---\n\nText\n");
$exact = static fn (string $text) => MarkdownFile::parse('2026-12-21.md', MarkdownFile::content('2026-12-21', null, null, $text))['content'] === $text;
check('a text comes back from the export exactly', $exact("```\ncode\n\n\n") && $exact("line  \n") && $exact("\n\nstarts late") && $exact('plain'));
check('markdown export without mood and text', MarkdownFile::content('2026-12-21', null, null, null) === "---\ndate: 2026-12-21\n---\n");

$v = Entry::versionOf('Text', 4, 'calm');
check('the version follows text, mood and word', $v === Entry::versionOf('Text', 4, 'calm') && $v !== Entry::versionOf('Text!', 4, 'calm') && $v !== Entry::versionOf('Text', 5, 'calm') && $v !== Entry::versionOf('Text', 4, null));
$named = ['lat' => 50.0, 'lon' => 10.0, 'name' => 'Smallby'];
check('the version knows whether a place name was looked up', Entry::versionOf('Text', 4, 'calm', [], $named + ['auto' => true]) !== Entry::versionOf('Text', 4, 'calm', [], $named + ['auto' => false]) && Entry::versionOf('Text', 4, 'calm', [], $named + ['auto' => true]) !== Entry::versionOf('Text', 4, 'calm', [], $named));
check('a change from an older version is refused', EntryService::isStale('old', 'new', 'mine') && EntryService::isStale('', 'new', 'mine') && EntryService::isStale('old', '', 'mine'));
check('a current or repeated change is accepted', !EntryService::isStale('a', 'a', 'b') && !EntryService::isStale('old', 'mine', 'mine') && !EntryService::isStale(null, 'new', 'mine'));

check('the version follows which lines the app put there', Entry::versionOf('**A?**', 4, null, [], [], ['A?']) !== Entry::versionOf('**A?**', 4, null) && Entry::versionOf('x', 4, null, [], [], ['A?', 'B?']) === Entry::versionOf('x', 4, null, [], [], ['B?', 'A?']) && Entry::versionOf(null, 4, null, [], [], ['A?']) === Entry::versionOf(null, 4, null));
$aside = ['name' => 'Far', 'auto' => false, 'pin' => ['lat' => 52, 'lon' => 13]];
check('the version follows a pin set aside', Entry::versionOf('Text', 4, 'calm', [], $aside) !== Entry::versionOf('Text', 4, 'calm', [], ['pin' => ['lat' => 52.1, 'lon' => 13]] + $aside) && Entry::versionOf('Text', 4, 'calm', [], $aside) !== Entry::versionOf('Text', 4, 'calm', [], ['name' => 'Far', 'auto' => false]));
check('a pin set aside keeps its position for the weather', EntryService::samePosition(['lat' => 52, 'lon' => 13], $aside) && EntryService::samePosition($aside, ['name' => 'Far', 'lat' => 52.0, 'lon' => 13.0]) && !EntryService::samePosition($aside, ['name' => 'Far']) && !EntryService::samePosition($aside, ['lat' => 48.0, 'lon' => 13.0]));
check('the weather of a pin set aside is not shown', Entry::pinAside($aside) && !Entry::pinAside(['lat' => 52, 'lon' => 13]) && !Entry::pinAside([]));
check('extras change the version only when present', Entry::versionOf('Text', 4, 'calm', [], []) === $v && Entry::versionOf('Text', 4, 'calm', ['sport']) !== $v && Entry::versionOf('Text', 4, 'calm', [], ['name' => 'Home']) !== $v);
check('activities are unique and checked', EntryService::cleanActivities(['sport', 'sport', 'a-1']) === ['sport', 'a-1'] && throws(fn () => EntryService::cleanActivities(['Sport!'])) && throws(fn () => EntryService::cleanActivities([1])));
check('coordinates are rounded, names trimmed', EntryService::cleanPlace(['lat' => '52.1234567', 'lon' => 13.4, 'name' => " Berlin\n"]) === ['lat' => 52.12346, 'lon' => 13.4, 'name' => 'Berlin']);
check('a pin waiting for an answer is kept aside from the position', EntryService::cleanPlace(['name' => 'x', 'pin' => ['lat' => '1.000001', 'lon' => 2]]) === ['name' => 'x', 'pin' => ['lat' => 1.0, 'lon' => 2.0]]);
check('a pin needs a name and no position', !isset(EntryService::cleanPlace(['name' => 'x', 'lat' => 1, 'lon' => 2, 'pin' => ['lat' => 3, 'lon' => 4]])['pin']) && EntryService::cleanPlace(['pin' => ['lat' => 3, 'lon' => 4]]) === []);
check('a broken pin fails', throws(fn () => EntryService::cleanPlace(['name' => 'x', 'pin' => ['lat' => 91, 'lon' => 0]])) && throws(fn () => EntryService::cleanPlace(['name' => 'x', 'pin' => 'here'])));
check('a recording id is time and chance', ReceivedRecordings::isId('1766300000000-a1b2c3') && !ReceivedRecordings::isId('../x') && !ReceivedRecordings::isId(null));

// Who may store a recording: claim, take over, release
$clock = new FakeClock();
$claims = new ReceivedRecordings(new FakeTable(), $clock);
$claim = fn (string $uid, string $id) => $claims->claim($uid, $id, "hash of $id");
$first = $claim('anna', 'r1');
check('a recording is claimed once', $first->state === ClaimState::Claimed && $claim('anna', 'r1')->state === ClaimState::Busy && $claim('ben', 'r1')->state === ClaimState::Claimed);
$clock->now += 601;
$second = $claim('anna', 'r1');
check('an abandoned claim is taken over', $second->state === ClaimState::Claimed && $second->claimedAt !== $first->claimedAt);
$claims->release('anna', 'r1', $first->claimedAt);
check('the first request cannot release what another took over', $claim('anna', 'r1')->state === ClaimState::Busy);
$claims->done('anna', 'r1');
$claims->release('anna', 'r1', $first->claimedAt);
$claims->release('anna', 'r1', $second->claimedAt);
check('a stored recording stays stored', $claim('anna', 'r1')->state === ClaimState::Stored);
$own = $claim('anna', 'r2');
$claims->release('anna', 'r2', $own->claimedAt);
check('a failed upload can be tried again', $claim('anna', 'r2')->state === ClaimState::Claimed);
// The first request stalls, the second takes over and fails, the first succeeds
$claim('anna', 'r3');
$clock->now += 601;
$second = $claim('anna', 'r3');
$claims->release('anna', 'r3', $second->claimedAt);
$claims->done('anna', 'r3');
check('a late success is remembered also after the one that took over failed', $claim('anna', 'r3')->state === ClaimState::Stored);
$clock->now += 1000000;
check('a received recording is never forgotten', $claim('anna', 'r1')->state === ClaimState::Stored);
$claims->deleteUserData('anna');
check('a deleted user leaves no recordings, others keep theirs', $claim('anna', 'r1')->state === ClaimState::Claimed && $claim('ben', 'r1')->state !== ClaimState::Stored);

// What an upload that was never noted as done leaves behind
$table = new FakeTable();
$claims = new ReceivedRecordings($table, $clock);
$claims->claim('anna', 'r1', 'hash a');
$claims->claim('anna', 'r2', 'hash a');
$claims->claim('ben', 'r1', 'hash b');
check('an upload that made no file is not open for a deletion', $claims->open() === []);
$claims->storing('anna', 'r1', 7);
$claims->storing('ben', 'r1', 8);
check('the others name their file and what belongs in it', $claims->open() === [
	['user' => 'anna', 'recording' => 'r1', 'file' => 7, 'hash' => 'hash a'],
	['user' => 'ben', 'recording' => 'r1', 'file' => 8, 'hash' => 'hash b'],
]);
$clock->now += 601;
check('who takes over learns of the earlier file', $claims->claim('anna', 'r1', 'hash a')->earlierFile === 7);
$claims->storing('ben', 'r1', null);
check('a file that did not get the content is forgotten', array_column($claims->open(), 'user') === ['anna']);
$claims->done('anna', 'r1');
check('nothing about the file stays once it is received', $claims->open() === [] && array_values(array_filter(array_column($table->rows, 'content_hash'))) === ['hash a', 'hash b']);

// A whole request: claim, store, done or release
$table = new FakeTable();
$claims = new ReceivedRecordings($table, $clock);
$stored = 0;
$store = function (\Closure $note, ?int $earlier) use (&$stored) {
	$note(5);
	$stored++;
};
$claims->receive('anna', 'r1', 'hash a', $store);
$claims->receive('anna', 'r1', 'hash a', $store);
check('a received voice note is stored once', $stored === 1 && $claims->open() === []);
check('a failed store gives the claim up and says why', throws(fn () => $claims->receive('anna', 'r2', 'hash b', function (\Closure $note) {
	$note(6);
	throw new InvalidInputException('no room');
})));
$earlierFile = 0;
$claims->receive('anna', 'r2', 'hash b', function (\Closure $note, ?int $earlier) use (&$earlierFile) {
	$earlierFile = $earlier;
});
check('the next request takes over at once and learns of the file', $earlierFile === 6);
$claims->claim('anna', 'r3', 'hash c');
check('while another request is at it, nothing is stored', throws(fn () => $claims->receive('anna', 'r3', 'hash c', $store)) && $stored === 1);

// The browser asks the same question in drafts.js and must get the same answer
$version = static fn (?array $e) => EntryService::versionAfter(
	EntryService::cleanContent($e['content'] ?? null),
	EntryService::validMood($e['mood'] ?? null),
	EntryService::cleanMoodWord($e['moodWord'] ?? null),
	EntryService::cleanActivities($e['activities'] ?? []),
	EntryService::cleanPlace($e['place'] ?? []),
	EntryService::cleanPrompts($e['prompts'] ?? []),
);
foreach (json_decode(file_get_contents(__DIR__ . '/../fixtures/same-entry.json'), true, flags: JSON_THROW_ON_ERROR) as $case) {
	check('same entry: ' . $case['name'], ($version($case['a']) === $version($case['b'])) === $case['same']);
}

// The PIN lock
$clock = new FakeClock();
$config = new FakeUserConfig();
$lock = new LockService($config, new FakeHasher(), $clock, new FakeLock());
$wrong = static function (callable $try): ?WrongPinException {
	try {
		$try();
		return null;
	} catch (WrongPinException $e) {
		return $e;
	}
};
check('a PIN is four to twelve digits', LockService::isPin('0000') && LockService::isPin('123456789012') && !LockService::isPin('123') && !LockService::isPin('1234567890123') && !LockService::isPin('12a4') && !LockService::isPin("1234\n") && !LockService::isPin(1234));
check('without a PIN there is no lock', $lock->state('anna') === ['enabled' => false, 'after' => 5] && throws(fn () => $lock->save('anna', null, null, 15)) && throws(fn () => $lock->save('anna', '12', null, null)) && throws(fn () => $lock->save('anna', '1234', null, 7)));
$lock->save('anna', '2580', null, 15);
check('the PIN is not stored as it is', $lock->state('anna') === ['enabled' => true, 'after' => 15] && !in_array('2580', $config->values['anna'], true) && $lock->state('ben')['enabled'] === false);
check('changing needs the current PIN', $wrong(fn () => $lock->save('anna', '1111', null, null)) !== null && $wrong(fn () => $lock->save('anna', null, '0000', 60)) !== null && $wrong(fn () => $lock->remove('anna', '0000')) !== null && $lock->state('anna') === ['enabled' => true, 'after' => 15]);
$lock->check('anna', '2580');
check('the right PIN starts the count anew', !isset($config->values['anna']['lock_failures']) && $wrong(fn () => $lock->check('anna', '0000'))->left === 4);
for ($i = 0; $i < 3; $i++) {
	$wrong(fn () => $lock->check('anna', '0000'));
}
$fifth = $wrong(fn () => $lock->check('anna', '0000'));
check('after five wrong PINs a pause', $fifth->wait === 60 && $wrong(fn () => $lock->check('anna', '2580'))?->wait === 60);
$clock->now += 59;
check('the pause counts down', $wrong(fn () => $lock->check('anna', '2580'))?->wait === 1);
$clock->now += 1;
for ($i = 0; $i < 4; $i++) {
	$wrong(fn () => $lock->check('anna', '0000'));
}
check('the next pause is longer', $wrong(fn () => $lock->check('anna', '0000'))->wait === 300 && LockService::waitAfter(15) === 900 && LockService::waitAfter(20) === 3600 && LockService::waitAfter(500) === 3600 && LockService::waitAfter(6) === 0);
$lock->reset('anna');
check('a reset removes the lock and its count', $lock->state('anna') === ['enabled' => false, 'after' => 5] && $config->values['anna'] === [] && $wrong(fn () => $lock->check('anna', 'anything')) === null);
$lock->save('anna', '2580', null, null);
for ($i = 0; $i < 5; $i++) {
	$wrong(fn () => $lock->check('anna', '0000'));
}
// What "occ user:setting anna cloudink lock_pin --delete" leaves behind
unset($config->values['anna']['lock_pin']);
$lock->save('anna', '1357', null, null);
check('a new PIN after an administrator removed one has no wait', $wrong(fn () => $lock->check('anna', '1357')) === null);

check('only what an administrator says in exact words counts', ProtectionService::declared('encrypted') === 'encrypted' && ProtectionService::declared(' not-encrypted ') === 'not-encrypted' && ProtectionService::declared('') === 'unknown' && ProtectionService::declared('yes') === 'unknown' && ProtectionService::declared('Encrypted') === 'unknown');
check('half or impossible coordinates fail', throws(fn () => EntryService::cleanPlace(['lat' => 52.0])) && throws(fn () => EntryService::cleanPlace(['lat' => 91, 'lon' => 0])));
check('weather is all or nothing', EntryService::cleanWeather(['code' => 3, 'max' => 7.3, 'min' => 3]) === ['code' => 3, 'max' => 7.3, 'min' => 3.0] && EntryService::cleanWeather(['code' => 3, 'max' => 7.3]) === [] && EntryService::cleanWeather('rain') === []);
check('weather answer is read', WeatherService::read('{"daily":{"weather_code":[3],"temperature_2m_max":[7.3],"temperature_2m_min":[3]}}') === ['code' => 3, 'max' => 7.3, 'min' => 3.0] && WeatherService::read('{"daily":{"weather_code":[null]}}') === null && WeatherService::read('nonsense') === null);

check('own activities need a name, built-in ones do not', Lists::activities([['id' => 'sport', 'icon' => 'x', 'name' => '']])[0]['name'] === '' && throws(fn () => Lists::activities([['id' => 'a1', 'name' => ' ']])));
check('templates drop bold marks and empty questions', Lists::templates([['id' => 't1', 'title' => 'T', 'questions' => ['**How?**', ' ']]])[0]['questions'] === ['How?'] && throws(fn () => Lists::templates([['id' => 't1', 'title' => 'T', 'questions' => []]])));
check('folders stay inside the files', Lists::folder('/a//b/') === 'a/b' && throws(fn () => Lists::folder('a/../b')) && throws(fn () => Lists::folder('/')));
$have = [['id' => 'sport', 'icon' => '1', 'name' => 'My sport', 'hidden' => false]];
$more = Lists::addMissing($have, [['id' => 'sport', 'icon' => '2', 'name' => 'Other'], ['id' => 'a2', 'name' => 'New'], ['id' => 'BAD'], 'x'], 60, Lists::activities(...));
check('import adds only missing activities', array_column($more, 'name') === ['My sport', 'New']);

check('only known files are attachments', AttachmentService::kind('a.JPG') === 'image' && AttachmentService::kind('a.webm') === 'audio' && AttachmentService::kind('a.svg') === null && AttachmentService::kind('a.php') === null);
check('file names cannot leave the folder', AttachmentService::cleanName('../../x.png') === 'x.png' && AttachmentService::cleanName('..\\y.png') === 'y.png' && AttachmentService::cleanName('.png') === 'file.png');

$md = MarkdownFile::content('2026-12-21', 5, 'calm: "so"', "One\n\n---\ntwo", ['sport'], ['name' => 'House'], ['code' => 3, 'max' => 7.5, 'min' => 1]);
$back = MarkdownFile::parse('2026/2026-12-21.md', $md);
check('an exported day is read back', $back['content'] === "One\n\n---\ntwo" && $back['mood'] === 5 && $back['moodWord'] === 'calm: "so"' && $back['activities'] === ['sport'] && $back['place'] === ['name' => 'House'] && $back['weather']['code'] === 3);
$rules = "---\n\nEin Gedanke dazwischen.\n\n---\n\nDanach";
check('text between two rules is kept', MarkdownFile::parse('2026-01-02.md', $rules)['content'] === $rules && MarkdownFile::parse('2026-01-02.md', "---\nHeute: viel passiert\n---\nmehr")['content'] === "---\nHeute: viel passiert\n---\nmehr" && MarkdownFile::parse('2026-01-02.md', "---\nidee: gut\n\nund mehr Text\n---")['content'] !== null);
$foreign = MarkdownFile::parse('2026-01-02.md', "---\ntitle: Alt\ntags:\n  - a\n- b\n# Notiz\nmood: 4\n---\nText");
check('front matter of other tools is still read', $foreign['content'] === 'Text' && $foreign['mood'] === 4);
check('a plain dated file is text, as it is', MarkdownFile::parse('2026-01-02.md', "\xEF\xBB\xBF\nHallo\r\nWelt\r\n")['content'] === "\nHallo\r\nWelt\r\n" && MarkdownFile::parse('notiz.md', 'x') === null);
check('a file written with Windows line breaks is read', MarkdownFile::parse('2026-01-02.md', "---\r\nmood: 4\r\n---\r\n\r\nHallo\r\nWelt\r\n")['content'] === "Hallo\nWelt");
check('Windows line breaks inside a text survive the export', MarkdownFile::parse('2026-12-21.md', MarkdownFile::content('2026-12-21', null, null, "a\r\nb\r\n"))['content'] === "a\r\nb\r\n");

$asked = MarkdownFile::content('2026-12-21', null, null, "**A?**\n\n- yes", [], [], [], ['A?', 'B "so"?']);
check('the questions of a day travel with it', MarkdownFile::parse('2026-12-21.md', $asked)['prompts'] === ['A?', 'B "so"?'] && MarkdownFile::parse('2026-01-02.md', 'x')['prompts'] === []);
check('odd questions are left out, not refused', EntryService::cleanPrompts(['A?', 7, ' ', str_repeat('x', EntryService::MAX_PROMPT_LENGTH + 1), 'B?']) === ['A?', 'B?'] && count(EntryService::cleanPrompts(array_fill(0, 200, 'A?'))) === EntryService::MAX_PROMPTS);

$file = tempnam(sys_get_temp_dir(), 'lb');
$zip = new ZipArchive();
$zip->open($file, ZipArchive::OVERWRITE);
$zip->addFromString('2026/2026-12-21.md', $md);
$zip->addFromString('2025/2025-01-01.md', "---\nmood: 9\n---\n");
$zip->addFromString('2025/2025-01-02.md', "---\ndate: 2025-01-02\n---\n");
$zip->addFromString('2025/2025-02-30.md', 'x');
$zip->addFromString('__MACOSX/2026/2026-12-21.md', 'muell');
$zip->addFromString('2024-01-01.md', str_repeat('x', ImportService::MAX_FILE + 1));
$zip->addFromString('bild.png', 'x');
$zip->addFromString('settings.json', '{"activities":[]}');
$zip->close();
$read = ImportService::read($file);
check('import reads good days only', array_keys($read['days']) === ['2026-12-21'] && $read['lists'] === ['activities' => []]);
check('import names what it cannot read', $read['invalid'] === ['2025/2025-01-01.md', '2025/2025-02-30.md', '2024-01-01.md']);
file_put_contents($file, 'no zip');
check('something else is refused', throws(fn () => ImportService::read($file)));
unlink($file);

$own = ['content' => 'Mine', 'mood' => 2, 'moodWord' => null, 'activities' => ['work'], 'place' => []];
$in = ['content' => 'Imported', 'mood' => 5, 'moodWord' => 'calm', 'activities' => ['work', 'sport'], 'place' => ['name' => 'House']];
$merged = ImportService::merge($own, $in);
check('import adds below and fills only gaps', $merged === ['content' => "Mine\n\nImported", 'mood' => 2, 'moodWord' => 'calm', 'activities' => ['work', 'sport'], 'place' => ['name' => 'House']]);
check('a second import changes nothing', ImportService::merge($merged, $in) === null);
$withAsked = ImportService::merge($own + ['prompts' => ['A?']], $in + ['prompts' => ['B?']]);
check('imported questions join the own ones with their text', $withAsked['prompts'] === ['A?', 'B?'] && ImportService::merge($withAsked, $in + ['prompts' => ['B?']]) === null);
$sunny = ['code' => 0, 'max' => 9.0, 'min' => 1.0];
$there = ['place' => ['lat' => 52, 'lon' => 13], 'weather' => $sunny];
$here = ['lat' => 52.0, 'lon' => 13.0];
$day = static fn (?string $content) => ['content' => $content, 'mood' => null, 'moodWord' => null, 'activities' => [], 'place' => []];
$code = "```\na\n\n\nb\n```";
$indented = "    a\n\n\n    b";
check('blank lines inside an indented code block tell two texts apart', ImportService::merge($day($indented), $day("    a\n\n    b"))['content'] === $indented . "\n\n    a\n\n    b");
check('blank lines inside a code block tell two texts apart', ImportService::merge($day($code), $day("```\na\n\nb\n```"))['content'] === $code . "\n\n```\na\n\nb\n```");
$once = ImportService::merge($day('own'), $day("new\n\n"))['content'];
check('the same text is not added twice', ImportService::merge($day($code), $day($code)) === null && ImportService::merge($day($once), $day("new\n\n")) === null && ImportService::merge($day("a\r\nb"), $day("a\nb")) === null);
check('appending keeps both texts as they are', ImportService::merge($day("```\ncode  \n\n"), $day('new'))['content'] === "```\ncode  \n\nnew" && ImportService::merge($day("own  "), $day("    indented\n\n"))['content'] === "own  \n\n    indented\n\n");
check('only the weather can be missing', ImportService::lacksWeather($here, [], $there) && !ImportService::lacksWeather($here, $sunny, $there) && !ImportService::lacksWeather(['lat' => 48.1, 'lon' => 11.6], [], $there) && !ImportService::lacksWeather($here, [], ['weather' => []] + $there));

check('a whole number is the same position as a float', EntryService::samePosition(['lat' => 52, 'lon' => 13], ['lat' => 52.0, 'lon' => 13.0]) && !EntryService::samePosition(['lat' => 52, 'lon' => 13], ['lat' => 52.1, 'lon' => 13.0]) && !EntryService::samePosition([], ['lat' => 0.0, 'lon' => 0.0]) && EntryService::samePosition(['name' => 'a'], []));
$day = static fn (?string $content) => ['content' => $content, 'mood' => null, 'moodWord' => null, 'activities' => [], 'place' => []];
check('a part of a text is a different text', ImportService::merge($day('The day was lovely and warm.'), $day('lovely'))['content'] === "The day was lovely and warm.\n\nlovely" && ImportService::merge($day("- Tea\n- Cake"), $day('- Tea'))['content'] === "- Tea\n- Cake\n\n- Tea");
check('paragraphs that are there are not added again', ImportService::merge($day("A\n\nB\n\nC"), $day("B\r\n\r\nC")) === null && ImportService::merge($day('A'), $day("A\n")) === null);

check('earlier attachment folders are remembered once', SettingsService::formerFolders([], 'Cloudink', 'New') === ['Cloudink'] && SettingsService::formerFolders(['Cloudink'], 'New', 'Cloudink') === ['New'] && SettingsService::formerFolders(['A', 'B'], 'C', 'D') === ['C', 'A', 'B']);

$switched = SettingsService::withinPlaces(['places' => false, 'weather' => true, 'map' => true]);
check('without places no weather and no map', $switched === ['places' => false, 'weather' => false, 'map' => false] && SettingsService::withinPlaces(['places' => true, 'weather' => true, 'map' => false]) === ['places' => true, 'weather' => true, 'map' => false]);

$item = static fn (string $id, string $title) => ['id' => $id, 'title' => $title];
$start = [$item('a', 'A'), $item('b', 'B')];
$there = [$item('a', 'A'), $item('b', 'B'), $item('c', 'from elsewhere')];
check('a save from an older state keeps what was added elsewhere', Lists::merge($start, $there, [...$start, $item('d', 'mine')]) === [...$there, $item('d', 'mine')]);
check('it removes and edits only what it touched', Lists::merge($start, [$item('a', 'A elsewhere'), $item('b', 'B')], [$item('a', 'A')]) === [$item('a', 'A elsewhere')] && Lists::merge($start, $there, [$item('b', 'B new')]) === [$item('b', 'B new'), $item('c', 'from elsewhere')]);
check('what was removed elsewhere stays removed, unless edited here', Lists::merge($start, [$item('a', 'A')], $start) === [$item('a', 'A')] && Lists::merge($start, [$item('a', 'A')], [$item('a', 'A'), $item('b', 'B new')]) === [$item('a', 'A'), $item('b', 'B new')]);
check('an edit elsewhere survives a removal here', Lists::merge($start, [$item('a', 'A'), $item('b', 'B elsewhere')], [$item('a', 'A')]) === [$item('a', 'A'), $item('b', 'B elsewhere')]);
check('different fields of one item are both kept', Lists::merge([['id' => 'a', 'name' => '', 'hidden' => false]], [['id' => 'a', 'name' => 'Run', 'hidden' => false]], [['id' => 'a', 'name' => '', 'hidden' => true]]) === [['id' => 'a', 'name' => 'Run', 'hidden' => true]]);
check('saving twice adds nothing twice', Lists::merge($start, [...$start, $item('d', 'mine')], [...$start, $item('d', 'mine')]) === [...$start, $item('d', 'mine')]);

$none = ['activities' => [], 'templates' => [], 'dailyQuestions' => []];
$prompt = static fn (string $title) => ['id' => 't', 'title' => $title, 'questions' => ['?']];
$first = Lists::withImported($none, ['templates' => [$prompt('first')]]);
$second = Lists::withImported(['templates' => $first['templates']['list']] + $none, ['templates' => [$prompt('second')]]);
check('a second import never writes over what the first brought', $first['templates']['added'] === 1 && $second['templates']['added'] === 0 && $second['templates']['list'] === [$prompt('first')]);

$week = ['id' => 'week', 'title' => '', 'questions' => [], 'hidden' => true];
check('a built-in prompt may keep its texts and be hidden', Lists::templates([$week]) === [$week] && Lists::templates([$prompt('x')]) === [$prompt('x')]);
check('an own prompt still needs a title and a question', throws(fn () => Lists::templates([['id' => 't', 'title' => '', 'questions' => ['?']]])) && throws(fn () => Lists::templates([['id' => 't', 'title' => 'T', 'questions' => []]])));
$full = array_map(static fn (int $i) => ['id' => "t$i", 'title' => 'T', 'questions' => ['?']], range(1, Lists::MAX_TEMPLATES));
check('changed built-in prompts do not take the place of own ones', count(Lists::templates([...$full, $week])) === Lists::MAX_TEMPLATES + 1 && throws(fn () => Lists::templates([...$full, $prompt('one more')])));
$imported = Lists::withImported(['templates' => $full] + $none, ['templates' => [$prompt('one more'), ['questions' => ['?'], 'hidden' => false] + $week]]);
check('an import never goes beyond the limit of own prompts', $imported['templates']['added'] === 0 && $imported['templates']['completed'] === 1 && !throws(fn () => Lists::templates($imported['templates']['list'])));
check('questions of the day are cleaned and limited', Lists::dailyQuestions(['**Why?**', ' ', 'How?']) === ['Why?', 'How?'] && Lists::dailyQuestions([]) === [] && throws(fn () => Lists::dailyQuestions('x')) && throws(fn () => Lists::dailyQuestions(array_fill(0, 101, '?'))));
$taken = Lists::withImported($none, ['dailyQuestions' => ['Why?']]);
$kept = Lists::withImported(['dailyQuestions' => ['Mine?']] + $none, ['dailyQuestions' => ['Why?']]);
check('imported questions of the day never replace own ones', $taken['dailyQuestions'] === ['list' => ['Why?'], 'added' => 1] && $kept['dailyQuestions'] === ['list' => ['Mine?'], 'added' => 0]);

$five = static fn (string $title, array $questions, bool $hidden = false) => ['id' => 'five-minutes', 'title' => $title, 'questions' => $questions, 'hidden' => $hidden];
check('two first changes of a built-in prompt keep both fields', Lists::mergeTemplates([], [$five('Short', [])], [$five('', ['Why?'])]) === [$five('Short', ['Why?'])]);
check('taking one change back keeps the other made elsewhere', Lists::mergeTemplates([$five('', ['Why?'])], [$five('Short', ['Why?'])], []) === [$five('Short', [])]);
check('a built-in prompt as it came is not stored by a merge', Lists::mergeTemplates([$five('Short', [])], [$five('Short', [])], []) === [] && Lists::mergeTemplates([], [], [$prompt('own')]) === [$prompt('own')]);
$removed = Lists::withImported($none, ['templates' => [$five('', [], true), $five('', [])]]);
check('an import never removes a built-in prompt', $removed['templates'] === ['list' => [], 'added' => 0, 'completed' => 0]);
$texts = Lists::withImported($none, ['templates' => [$five('Short', ['Why?'], true)]]);
check('the texts of a removed built-in prompt come along, in use', $texts['templates'] === ['list' => [$five('Short', ['Why?'])], 'added' => 0, 'completed' => 1]);

$gone = ['templates' => [$five('', [], true)]] + $none;
$got = Lists::withImported($gone, ['templates' => [$five('Short', ['Why?'])]]);
check('a removed built-in prompt gets imported texts and stays removed', $got['templates'] === ['list' => [$five('Short', ['Why?'], true)], 'added' => 0, 'completed' => 1]);
$part = Lists::withImported(['templates' => [$five('Mine', [])]] + $none, ['templates' => [$five('Other', ['Why?'], true)]]);
check('imported texts only take the place of the app\'s own', $part['templates'] === ['list' => [$five('Mine', ['Why?'])], 'added' => 0, 'completed' => 1]);
$again = Lists::withImported(['templates' => $got['templates']['list']] + $none, ['templates' => [$five('Else', ['How?'])]]);
check('texts of the user stay, and an import twice adds nothing', $again['templates'] === ['list' => $got['templates']['list'], 'added' => 0, 'completed' => 0]);

$zero = Lists::withImported(['templates' => [$five('0', [])]] + $none, ['templates' => [$five('Other', ['Why?'])]]);
check('a title "0" is one and stays', $zero['templates']['list'] === [$five('0', ['Why?'])]);

// "What's new"
$config = new FakeUserConfig();
$slow = new BeatenLock();
$news = new WhatsNewService($config, new FakeApps('0.3.0'), new FakeEntries(3), $slow);
$newcomer = new WhatsNewService($config, new FakeApps('0.3.0'), new FakeEntries(0), new FakeLock());
check('who used Cloudink before starts from 0.2.0, somebody new from now', $news->state('anna')['lastSeen'] === '0.2.0' && $newcomer->state('ben')['lastSeen'] === '0.3.0');
$news->seen('anna', '0.3.0');
$news->seen('anna', '0.2.0');
check('what was read stays read', $news->state('anna')['lastSeen'] === '0.3.0');
$slow->first = static function () use ($config): void {
	$config->values['cleo']['last_seen_version'] = '0.3.0';
};
check('a first visit does not take back what another one read meanwhile', $news->state('cleo')['lastSeen'] === '0.3.0' && $config->values['cleo']['last_seen_version'] === '0.3.0');

echo $failures === 0 ? "All checks passed\n" : "$failures check(s) failed\n";
exit($failures === 0 ? 0 : 1);
