<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\Db\Entry;
use OCA\Cloudink\Db\EntryMapper;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\Exception as DbException;

class EntryService {
	public const MAX_CONTENT_LENGTH = 100000;
	public const MAX_MOOD_WORD_LENGTH = 40;
	public const MAX_RANGE_DAYS = 400;
	public const MAX_SEARCH_LENGTH = 100;
	public const MAX_SEARCH_WORDS = 5;
	public const MAX_SEARCH_RESULTS = 100;
	public const MAX_ACTIVITIES = 30;
	private const WRITE_ATTEMPTS = 5;
	public const MAX_PLACE_LENGTH = 120;
	public const MAX_PROMPTS = 100;
	public const MAX_PROMPT_LENGTH = 500;
	public const ACTIVITY_ID = '/^[a-z0-9-]{1,32}$/D';

	public function __construct(
		private EntryMapper $mapper,
		private ITimeFactory $timeFactory,
	) {
	}

	public function get(string $userId, string $date): ?Entry {
		return $this->mapper->findByDate($userId, self::validDate($date));
	}

	/**
	 * Create, update or remove the entry of a day. A day with nothing in it is
	 * removed, so empty days never count as written.
	 *
	 * @param ?string $base version the change is based on; null skips the check
	 * @param ?array $activities null keeps what is there, [] removes
	 * @param ?array $place likewise
	 * @throws ConflictException the entry was changed in the meantime
	 */
	public function save(
		string $userId,
		string $date,
		?string $content,
		?int $mood,
		?string $moodWord,
		?string $base = null,
		?array $activities = null,
		?array $place = null,
		?array $prompts = null,
	): ?Entry {
		$date = self::validDate($date);
		$content = self::cleanContent($content);
		$mood = self::validMood($mood);
		$moodWord = self::cleanMoodWord($moodWord);
		$activities = $activities === null ? null : self::cleanActivities($activities);
		$place = $place === null ? null : self::cleanPlace($place);
		$prompts = $prompts === null ? null : self::cleanPrompts($prompts);

		// Each round reads, decides and writes only if nobody wrote in between
		for ($attempt = 0; $attempt < self::WRITE_ATTEMPTS; $attempt++) {
			$existing = $this->mapper->findByDate($userId, $date);
			$nextActivities = $activities ?? $existing?->activityList() ?? [];
			$nextPlace = $place ?? $existing?->placeData() ?? [];
			// Without text there is no question in it
			$nextPrompts = $content === null ? [] : $prompts ?? $existing?->promptList() ?? [];
			$next = self::versionAfter($content, $mood, $moodWord, $nextActivities, $nextPlace, $nextPrompts);
			// Nothing of it: the day has no entry
			$empty = $next === '';
			if (self::isStale($base, $existing?->version() ?? '', $next)) {
				throw new ConflictException($existing);
			}
			if ($empty) {
				if ($existing === null || $this->mapper->deleteIfUnchanged($existing)) {
					return null;
				}
				continue;
			}

			$now = $this->timeFactory->getTime();
			if ($existing === null) {
				$entry = new Entry();
				$entry->setUserId($userId);
				$entry->setEntryDate($date);
				self::fill($entry, $content, $mood, $moodWord, $nextActivities, $nextPlace, $nextPrompts);
				$entry->setRevision(0);
				$entry->setCreatedAt($now);
				$entry->setUpdatedAt($now);
				try {
					return $this->mapper->insert($entry);
				} catch (DbException $e) {
					// Another request created the day just now: look at it again
					if ($e->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
						throw $e;
					}
					continue;
				}
			}

			// The weather belongs to the coordinates it was fetched for
			if (!self::samePosition($existing->placeData(), $nextPlace)) {
				$existing->setWeather(null);
			}
			self::fill($existing, $content, $mood, $moodWord, $nextActivities, $nextPlace, $nextPrompts);
			$existing->setUpdatedAt($now);
			if ($this->mapper->updateIfUnchanged($existing)) {
				return $existing;
			}
		}
		throw new ConflictException($this->mapper->findByDate($userId, $date));
	}

	/**
	 * The version a day has with these cleaned values, '' when there is nothing
	 * of it. The browser decides with drafts.js whether two entries are the same
	 * to the server; tests/fixtures/same-entry.json holds both to one answer.
	 */
	public static function versionAfter(?string $content, ?int $mood, ?string $moodWord, array $activities, array $place, array $prompts): string {
		if ($content === null && $mood === null && $moodWord === null && $activities === [] && $place === []) {
			return '';
		}
		return Entry::versionOf($content, $mood, $moodWord, $activities, $place, $prompts);
	}

	private static function fill(Entry $entry, ?string $content, ?int $mood, ?string $moodWord, array $activities, array $place, array $prompts): void {
		$entry->setContent($content);
		$entry->setMood($mood);
		$entry->setMoodWord($moodWord);
		$entry->setActivities($activities === [] ? null : json_encode($activities));
		$entry->setPlace($place === [] ? null : json_encode($place, JSON_UNESCAPED_UNICODE));
		$entry->setPrompts($prompts === [] ? null : json_encode($prompts, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
	}

	/** Keep the fetched weather of an entry, unless it changed meanwhile */
	public function setWeather(Entry $entry, array $weather): Entry {
		$before = $entry->getWeather();
		$entry->setWeather(json_encode($weather));
		if (!$this->mapper->updateIfUnchanged($entry)) {
			$entry->setWeather($before);
		}
		return $entry;
	}

	/**
	 * Only a note beside the text, so what does not fit is left out instead of
	 * refusing to save the day.
	 *
	 * @return string[]
	 */
	public static function cleanPrompts(array $prompts): array {
		$clean = [];
		foreach ($prompts as $prompt) {
			if (is_string($prompt) && trim($prompt) !== '' && mb_strlen($prompt) <= self::MAX_PROMPT_LENGTH) {
				$clean[] = $prompt;
			}
		}
		return array_slice($clean, -self::MAX_PROMPTS);
	}

	/**
	 * @return string[]
	 */
	public static function cleanActivities(array $activities): array {
		$clean = [];
		foreach ($activities as $id) {
			if (!is_string($id) || !preg_match(self::ACTIVITY_ID, $id)) {
				throw new InvalidInputException('invalid activity');
			}
			$clean[$id] = $id;
		}
		if (count($clean) > self::MAX_ACTIVITIES) {
			throw new InvalidInputException('too many activities');
		}
		return array_values($clean);
	}

	/**
	 * A coordinate to about a metre; more would only be noise. Not round(): for
	 * values on a boundary it and the browser disagree, and roundDegrees in
	 * places.js has to get the same. Plain arithmetic does on both sides.
	 */
	public static function degrees(float $value): float {
		// + 0.0: no negative zero
		return ($value < 0 ? -1 : 1) * floor(abs($value) * 1e5 + 0.5) / 1e5 + 0.0;
	}

	/**
	 * Coordinates, a name, both or nothing. `auto` remembers where the name came
	 * from: true when it was looked up, false when the user decided on it.
	 *
	 * @return array{lat?: float, lon?: float, name?: string, auto?: bool}
	 */
	public static function cleanPlace(array $place): array {
		$clean = [];
		$lat = $place['lat'] ?? null;
		$lon = $place['lon'] ?? null;
		if ($lat !== null || $lon !== null) {
			if (!is_numeric($lat) || !is_numeric($lon) || abs((float)$lat) > 90 || abs((float)$lon) > 180) {
				throw new InvalidInputException('invalid coordinates');
			}
			$clean['lat'] = self::degrees((float)$lat);
			$clean['lon'] = self::degrees((float)$lon);
		}
		$name = $place['name'] ?? '';
		if (!is_string($name)) {
			throw new InvalidInputException('invalid place');
		}
		$name = trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $name) ?? '');
		if ($name !== '') {
			$clean['name'] = mb_substr($name, 0, self::MAX_PLACE_LENGTH);
		}
		// The pin of a place that got another name: kept aside, and used nowhere,
		// until the user says it still fits
		$pin = $place['pin'] ?? null;
		if ($pin !== null && isset($clean['name']) && !isset($clean['lat'])) {
			$pin = is_array($pin) ? self::cleanPlace(['lat' => $pin['lat'] ?? null, 'lon' => $pin['lon'] ?? null]) : [];
			if (!isset($pin['lat'])) {
				throw new InvalidInputException('invalid coordinates');
			}
			$clean['pin'] = $pin;
		}
		if ($clean !== [] && is_bool($place['auto'] ?? null)) {
			$clean['auto'] = $place['auto'];
		}
		return $clean;
	}

	/**
	 * Weather as it came with an import: all three values or nothing.
	 *
	 * @return array{code?: int, max?: float, min?: float}
	 */
	public static function cleanWeather(mixed $weather): array {
		if (!is_array($weather)) {
			return [];
		}
		$code = $weather['code'] ?? null;
		$max = $weather['max'] ?? null;
		$min = $weather['min'] ?? null;
		if (!is_int($code) || $code < 0 || $code > 99 || !is_numeric($max) || !is_numeric($min)
			|| abs((float)$max) > 100 || abs((float)$min) > 100) {
			return [];
		}
		return ['code' => $code, 'max' => (float)$max, 'min' => (float)$min];
	}

	/**
	 * Whether two places have the same coordinates, those of a pin set aside
	 * included: its weather stays until the pin is given up. A whole number
	 * comes back from the database as an integer, a new one is a float.
	 */
	public static function samePosition(array $a, array $b): bool {
		$point = static function (array $place): ?array {
			$at = isset($place['lat']) ? $place : ($place['pin'] ?? []);
			return isset($at['lat'], $at['lon']) ? [(float)$at['lat'], (float)$at['lon']] : null;
		};
		return $point($a) === $point($b);
	}

	/**
	 * A change is stale when the entry is no longer the one it started from,
	 * unless it would not change anything (a repeated request).
	 */
	public static function isStale(?string $base, string $current, string $next): bool {
		return $base !== null && $base !== $current && $next !== $current;
	}

	public function delete(string $userId, string $date): void {
		$entry = $this->mapper->findByDate($userId, self::validDate($date));
		if ($entry !== null) {
			$this->mapper->delete($entry);
		}
	}

	/**
	 * @return Entry[]
	 */
	public function range(string $userId, string $from, string $to): array {
		$from = self::validDate($from);
		$to = self::validDate($to);
		if ($from > $to) {
			throw new InvalidInputException('from must not be after to');
		}
		$days = (new \DateTimeImmutable($from))->diff(new \DateTimeImmutable($to))->days;
		if ($days > self::MAX_RANGE_DAYS) {
			throw new InvalidInputException('range too long');
		}
		return $this->mapper->findRange($userId, $from, $to);
	}

	/**
	 * @return Entry[]
	 */
	public function onThisDay(string $userId, string $date): array {
		return $this->mapper->findSameDayEarlierYears($userId, self::validDate($date));
	}

	/**
	 * @return array{words: string[], entries: Entry[], more: bool}
	 */
	public function search(string $userId, string $query): array {
		$words = self::searchWords($query);
		if ($words === []) {
			return ['words' => [], 'entries' => [], 'more' => false];
		}
		$entries = $this->mapper->search($userId, $words, self::MAX_SEARCH_RESULTS + 1);
		return [
			'words' => $words,
			'entries' => array_slice($entries, 0, self::MAX_SEARCH_RESULTS),
			'more' => count($entries) > self::MAX_SEARCH_RESULTS,
		];
	}

	/**
	 * Words of a search query. A query of a single character finds too much.
	 *
	 * @return string[]
	 */
	public static function searchWords(string $query): array {
		$query = trim(preg_replace('/[\x00-\x1F\x7F\s]+/u', ' ', $query) ?? '');
		if (mb_strlen($query) < 2) {
			return [];
		}
		if (mb_strlen($query) > self::MAX_SEARCH_LENGTH) {
			throw new InvalidInputException('query too long');
		}
		return array_slice(array_values(array_unique(explode(' ', $query))), 0, self::MAX_SEARCH_WORDS);
	}

	/**
	 * @return array{streak: int, longest: int, total: int, months: list<string>}
	 */
	public function summary(string $userId, string $today): array {
		$today = self::validDate($today);
		// Decades of days; the longest run can lie anywhere in them
		$dates = $this->mapper->findRecentDates($userId, 40000);
		return [
			'streak' => self::streak($dates, $today),
			'longest' => self::longestStreak($dates),
			'total' => $this->mapper->countByUser($userId),
			// 'Y-m' with entries, to jump to
			'months' => array_values(array_unique(array_map(static fn (string $date) => substr($date, 0, 7), $dates))),
		];
	}

	/**
	 * @return Entry[]
	 */
	public function all(string $userId): array {
		return $this->mapper->findAll($userId);
	}

	public function moods(string $userId): array {
		return $this->mapper->findMoods($userId);
	}

	/**
	 * @param string $monthDay 'MM-DD'
	 * @return Entry[]
	 */
	public function onMonthDay(string $userId, string $monthDay): array {
		return $this->mapper->findByMonthDay($userId, $monthDay);
	}

	public function deleteUserData(string $userId): void {
		$this->mapper->deleteByUser($userId);
	}

	/**
	 * Days in a row with an entry, counted back from today. A day without an
	 * entry yet today does not break the streak: it then counts from yesterday.
	 *
	 * @param string[] $datesDesc dates with an entry, newest first
	 */
	public static function streak(array $datesDesc, string $today): int {
		$set = array_flip($datesDesc);
		$day = new \DateTimeImmutable($today);
		if (!isset($set[$today])) {
			$day = $day->modify('-1 day');
		}
		$count = 0;
		while (isset($set[$day->format('Y-m-d')])) {
			$count++;
			$day = $day->modify('-1 day');
		}
		return $count;
	}

	/**
	 * The most days in a row that ever had an entry.
	 *
	 * @param string[] $datesDesc dates with an entry, newest first
	 */
	public static function longestStreak(array $datesDesc): int {
		$longest = 0;
		$count = 0;
		$expected = null;
		foreach ($datesDesc as $date) {
			$count = $date === $expected ? $count + 1 : 1;
			$longest = max($longest, $count);
			$expected = (new \DateTimeImmutable($date))->modify('-1 day')->format('Y-m-d');
		}
		return $longest;
	}

	public static function validDate(string $date): string {
		if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
			throw new InvalidInputException('invalid date');
		}
		[$y, $m, $d] = array_map('intval', explode('-', $date));
		if (!checkdate($m, $d, $y)) {
			throw new InvalidInputException('invalid date');
		}
		return $date;
	}

	public static function validMood(?int $mood): ?int {
		if ($mood === null) {
			return null;
		}
		if ($mood < 1 || $mood > 5) {
			throw new InvalidInputException('mood must be between 1 and 5');
		}
		return $mood;
	}

	public static function cleanContent(?string $content): ?string {
		if ($content === null) {
			return null;
		}
		// Keep line breaks and tabs, drop other control characters
		$content = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $content) ?? '';
		if (mb_strlen($content) > self::MAX_CONTENT_LENGTH) {
			throw new InvalidInputException('content too long');
		}
		return trim($content) === '' ? null : $content;
	}

	public static function cleanMoodWord(?string $word): ?string {
		if ($word === null) {
			return null;
		}
		$word = trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $word) ?? '');
		if ($word === '') {
			return null;
		}
		return mb_substr($word, 0, self::MAX_MOOD_WORD_LENGTH);
	}
}
