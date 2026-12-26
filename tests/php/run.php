<?php

// Plain-PHP checks for the pure functions of EntryService (no Nextcloud needed).
// Run: php tests/php/run.php

declare(strict_types=1);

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
// Only the static version function of Entry is checked here
require __DIR__ . '/stubs.php';
require __DIR__ . '/../../lib/Db/Entry.php';

use OCA\Cloudink\Db\Entry;
use OCA\Cloudink\Export\MarkdownFile;
use OCA\Cloudink\Photos\PhotoDay;
use OCA\Cloudink\Reminder\Anniversary;
use OCA\Cloudink\Reminder\Schedule;
use OCA\Cloudink\Service\AttachmentService;
use OCA\Cloudink\Service\EntryService;
use OCA\Cloudink\Service\ImportService;
use OCA\Cloudink\Service\InvalidInputException;
use OCA\Cloudink\Service\JournalService;
use OCA\Cloudink\Service\PlaceNameService;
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
$found = json_encode([
	['name' => 'Newton', 'lat' => '56.5', 'lon' => '-3.5'],
	['name' => 'Newton', 'lat' => '50.12', 'lon' => '10.02'],
	['name' => 'Waterton (Lake)', 'lat' => '50.14', 'lon' => '9.95'],
	['name' => 'Köln', 'namedetails' => ['name:en' => 'Cologne'], 'lat' => '50.94', 'lon' => '6.96'],
]);
check('a searched place close by counts before a better known one', PlaceNameService::pick($found, 'Newton', [50.0, 10.0]) === ['lat' => 50.12, 'lon' => 10.02]);
check('without a position close by the best known one counts', PlaceNameService::pick($found, 'newton', [10.0, 10.0]) === ['lat' => 56.5, 'lon' => -3.5]);
check('additions in brackets or after a comma do not matter', PlaceNameService::pick($found, 'Waterton, Somewhere', null) === ['lat' => 50.14, 'lon' => 9.95]);
check('a name in another language counts', PlaceNameService::pick($found, 'Cologne', null) === ['lat' => 50.94, 'lon' => 6.96]);
check('a name that is only similar leads nowhere', PlaceNameService::pick($found, 'Newton Garden', null) === null && PlaceNameService::pick('{"error":"x"}', 'Newton', null) === null);
check('a district is named with its city', PlaceNameService::read('{"address":{"suburb":"Camden","borough":"Camden Town","city":"London"}}') === 'Camden, London');
check('a town is not named twice', PlaceNameService::read('{"address":{"city_district":"Newton (East)","town":"Newton (East)"}}') === 'Newton (East)');
check('an answer without address has no name', PlaceNameService::read('{"error":"Unable to geocode"}') === null);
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
check('markdown export has mood and text', MarkdownFile::content('2026-12-21', 5, 'calm "so"', "Text\n\n") === "---\ndate: 2026-12-21\nmood: 5\nmood_word: \"calm \\\"so\\\"\"\n---\n\nText\n");
check('markdown export without mood and text', MarkdownFile::content('2026-12-21', null, null, null) === "---\ndate: 2026-12-21\n---\n");

$v = Entry::versionOf('Text', 4, 'calm');
check('the version follows text, mood and word', $v === Entry::versionOf('Text', 4, 'calm') && $v !== Entry::versionOf('Text!', 4, 'calm') && $v !== Entry::versionOf('Text', 5, 'calm') && $v !== Entry::versionOf('Text', 4, null));
$named = ['lat' => 50.0, 'lon' => 10.0, 'name' => 'Smallby'];
check('the version knows whether a place name was looked up', Entry::versionOf('Text', 4, 'calm', [], $named + ['auto' => true]) !== Entry::versionOf('Text', 4, 'calm', [], $named + ['auto' => false]) && Entry::versionOf('Text', 4, 'calm', [], $named + ['auto' => true]) !== Entry::versionOf('Text', 4, 'calm', [], $named));
check('a change from an older version is refused', EntryService::isStale('old', 'new', 'mine') && EntryService::isStale('', 'new', 'mine') && EntryService::isStale('old', '', 'mine'));
check('a current or repeated change is accepted', !EntryService::isStale('a', 'a', 'b') && !EntryService::isStale('old', 'mine', 'mine') && !EntryService::isStale(null, 'new', 'mine'));

check('the version follows which lines the app put there', Entry::versionOf('**A?**', 4, null, [], [], ['A?']) !== Entry::versionOf('**A?**', 4, null) && Entry::versionOf('x', 4, null, [], [], ['A?', 'B?']) === Entry::versionOf('x', 4, null, [], [], ['B?', 'A?']) && Entry::versionOf(null, 4, null, [], [], ['A?']) === Entry::versionOf(null, 4, null));
check('extras change the version only when present', Entry::versionOf('Text', 4, 'calm', [], []) === $v && Entry::versionOf('Text', 4, 'calm', ['sport']) !== $v && Entry::versionOf('Text', 4, 'calm', [], ['name' => 'Home']) !== $v);
check('activities are unique and checked', EntryService::cleanActivities(['sport', 'sport', 'a-1']) === ['sport', 'a-1'] && throws(fn () => EntryService::cleanActivities(['Sport!'])) && throws(fn () => EntryService::cleanActivities([1])));
check('coordinates are rounded, names trimmed', EntryService::cleanPlace(['lat' => '52.1234567', 'lon' => 13.4, 'name' => " Berlin\n"]) === ['lat' => 52.12346, 'lon' => 13.4, 'name' => 'Berlin']);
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
check('a plain dated file is text', MarkdownFile::parse('2026-01-02.md', "\xEF\xBB\xBFHallo\r\nWelt\r\n")['content'] === "Hallo\nWelt" && MarkdownFile::parse('notiz.md', 'x') === null);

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
check('only the weather can be missing', ImportService::lacksWeather($here, [], $there) && !ImportService::lacksWeather($here, $sunny, $there) && !ImportService::lacksWeather(['lat' => 48.1, 'lon' => 11.6], [], $there) && !ImportService::lacksWeather($here, [], ['weather' => []] + $there));

check('a whole number is the same position as a float', EntryService::samePosition(['lat' => 52, 'lon' => 13], ['lat' => 52.0, 'lon' => 13.0]) && !EntryService::samePosition(['lat' => 52, 'lon' => 13], ['lat' => 52.1, 'lon' => 13.0]) && !EntryService::samePosition([], ['lat' => 0.0, 'lon' => 0.0]) && EntryService::samePosition(['name' => 'a'], []));
$day = static fn (?string $content) => ['content' => $content, 'mood' => null, 'moodWord' => null, 'activities' => [], 'place' => []];
check('a part of a text is a different text', ImportService::merge($day('The day was lovely and warm.'), $day('lovely'))['content'] === "The day was lovely and warm.\n\nlovely" && ImportService::merge($day("- Tea\n- Cake"), $day('- Tea'))['content'] === "- Tea\n- Cake\n\n- Tea");
check('paragraphs that are there are not added again', ImportService::merge($day("A\n\nB\n\n\nC"), $day("B\r\n\r\nC")) === null && ImportService::merge($day('A'), $day("A\n")) === null);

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

$none = ['activities' => [], 'templates' => []];
$prompt = static fn (string $title) => ['id' => 't', 'title' => $title, 'questions' => ['?']];
$first = Lists::withImported($none, ['templates' => [$prompt('first')]]);
$second = Lists::withImported(['templates' => $first['templates']['list']] + $none, ['templates' => [$prompt('second')]]);
check('a second import never writes over what the first brought', $first['templates']['added'] === 1 && $second['templates']['added'] === 0 && $second['templates']['list'] === [$prompt('first')]);

echo $failures === 0 ? "All checks passed\n" : "$failures check(s) failed\n";
exit($failures === 0 ? 0 : 1);
