<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\Export\MarkdownFile;

/**
 * Takes over a Cloudink export. It only ever adds: a day that exists is left
 * as it is, or gets the imported text below its own.
 */
class ImportService {
	public const MAX_UPLOAD = 20 * 1024 * 1024;
	public const MAX_FILES = 20000;
	// Unpacked size of everything that is read, against ZIP bombs
	public const MAX_TOTAL = 60 * 1024 * 1024;
	// 100,000 characters of up to four bytes, plus the front matter
	public const MAX_FILE = 4 * EntryService::MAX_CONTENT_LENGTH + 8192;

	public function __construct(
		private EntryService $entries,
		private SettingsService $settings,
	) {
	}

	/**
	 * What is in the ZIP, without storing anything.
	 *
	 * @return array{days: int, existing: int, from: ?string, to: ?string, activities: int, templates: int, completedTemplates: int, dailyQuestions: int, invalid: string[]}
	 */
	public function preview(string $userId, string $zipPath): array {
		['days' => $days, 'lists' => $lists, 'invalid' => $invalid] = self::read($zipPath);
		$new = Lists::withImported($this->settings->get($userId), $lists);
		$own = [];
		foreach ($this->entries->all($userId) as $entry) {
			$own[$entry->getEntryDate()] = true;
		}
		return [
			'days' => count($days),
			'existing' => count(array_intersect_key($days, $own)),
			'from' => array_key_first($days),
			'to' => array_key_last($days),
			'activities' => $new['activities']['added'],
			'templates' => $new['templates']['added'],
			'completedTemplates' => $new['templates']['completed'],
			'dailyQuestions' => $new['dailyQuestions']['added'],
			'invalid' => array_slice($invalid, 0, 10),
		];
	}

	/**
	 * @param bool $append add to days that exist, instead of leaving them alone
	 * @return array{added: int, appended: int, skipped: int, activities: int, templates: int, completedTemplates: int, dailyQuestions: int, failed: string[], settings: array}
	 */
	public function run(string $userId, string $zipPath, bool $append): array {
		['days' => $days, 'lists' => $lists, 'invalid' => $failed] = self::read($zipPath);
		// The app takes the names of activities and prompts the days may use
		$taken = $this->settings->addToLists($userId, $lists);
		$result = ['added' => 0, 'appended' => 0, 'skipped' => 0] + $taken;
		foreach ($days as $date => $day) {
			try {
				$existing = $this->entries->get($userId, $date);
				if ($existing !== null && !$append) {
					$result['skipped']++;
					continue;
				}
				if ($existing !== null) {
					$next = self::merge([
						'content' => $existing->getContent(),
						'mood' => $existing->getMood(),
						'moodWord' => $existing->getMoodWord(),
						'activities' => $existing->activityList(),
						'place' => $existing->placeData(),
						'prompts' => $existing->promptList(),
					], $day);
					if ($next === null) {
						if (!self::lacksWeather($existing->placeData(), $existing->weatherData(), $day)) {
							$result['skipped']++;
						} elseif ($this->entries->setWeather($existing, $day['weather'])->weatherData() === []) {
							// Changed meanwhile
							$failed[] = $date;
						} else {
							$result['appended']++;
						}
						continue;
					}
				} else {
					$next = $day;
				}
				// The base makes sure nothing written meanwhile gets lost
				$saved = $this->entries->save(
					$userId,
					$date,
					$next['content'],
					$next['mood'],
					$next['moodWord'],
					$existing?->version() ?? '',
					$next['activities'],
					$next['place'],
					$next['prompts'] ?? [],
				);
				if ($saved !== null && self::lacksWeather($saved->placeData(), $saved->weatherData(), $day)) {
					$this->entries->setWeather($saved, $day['weather']);
				}
				$result[$existing === null ? 'added' : 'appended']++;
			} catch (ConflictException|InvalidInputException) {
				$failed[] = $date;
			}
		}
		$result['failed'] = array_slice($failed, 0, 10);
		// The app takes the new names of activities and prompts from here
		$result['settings'] = $this->settings->get($userId);
		return $result;
	}

	/**
	 * The checked days of a ZIP, oldest first.
	 *
	 * @return array{days: array<string, array>, lists: array, invalid: string[]}
	 */
	public static function read(string $zipPath): array {
		$zip = new \ZipArchive();
		if ($zip->open($zipPath, \ZipArchive::RDONLY) !== true) {
			throw new InvalidInputException('not a ZIP file');
		}
		$days = [];
		$lists = [];
		$invalid = [];
		$total = 0;
		try {
			if ($zip->numFiles > self::MAX_FILES) {
				throw new InvalidInputException('too many files');
			}
			for ($i = 0; $i < $zip->numFiles; $i++) {
				$name = (string)$zip->getNameIndex($i);
				$base = basename($name);
				// Folders and what macOS adds to a ZIP
				if (str_ends_with($name, '/') || str_starts_with($name, '__MACOSX/') || str_starts_with($base, '.')) {
					continue;
				}
				$isDay = preg_match('/^\d{4}-\d{2}-\d{2}\.md$/D', $base) === 1;
				if (!$isDay && $base !== 'settings.json') {
					continue;
				}
				// Read one byte more than allowed: the size in the ZIP may lie
				$data = $zip->getFromIndex($i, self::MAX_FILE + 1);
				if ($data === false || strlen($data) > self::MAX_FILE || !mb_check_encoding($data, 'UTF-8')) {
					$invalid[] = $name;
					continue;
				}
				$total += strlen($data);
				if ($total > self::MAX_TOTAL) {
					throw new InvalidInputException('too much data');
				}
				if (!$isDay) {
					$json = json_decode($data, true);
					$lists = is_array($json) ? $json : [];
					continue;
				}
				try {
					$day = self::clean(MarkdownFile::parse($name, $data));
				} catch (InvalidInputException) {
					$invalid[] = $name;
					continue;
				}
				// An empty day would not count anyway; the first of two wins
				if ($day !== null && !isset($days[$day['date']])) {
					$days[$day['date']] = $day;
				}
			}
		} finally {
			$zip->close();
		}
		ksort($days);
		return ['days' => $days, 'lists' => $lists, 'invalid' => $invalid];
	}

	/** The same rules as for a day written in the app; null for an empty day */
	private static function clean(array $day): ?array {
		$mood = $day['mood'];
		$word = $day['moodWord'];
		if (($mood !== null && !is_int($mood)) || ($word !== null && !is_scalar($word))
			|| !is_array($day['activities']) || !is_array($day['place'])) {
			throw new InvalidInputException('invalid front matter');
		}
		$clean = [
			'date' => EntryService::validDate($day['date']),
			'content' => EntryService::cleanContent($day['content']),
			'mood' => EntryService::validMood($mood),
			'moodWord' => EntryService::cleanMoodWord($word === null ? null : (string)$word),
			'activities' => EntryService::cleanActivities($day['activities']),
			'place' => EntryService::cleanPlace($day['place']),
			'weather' => EntryService::cleanWeather($day['weather']),
			'prompts' => is_array($day['prompts']) ? EntryService::cleanPrompts($day['prompts']) : [],
		];
		$empty = $clean['content'] === null && $clean['mood'] === null && $clean['moodWord'] === null
			&& $clean['activities'] === [] && $clean['place'] === [];
		return $empty ? null : $clean;
	}

	/** Whether a day has no weather, and the imported one was fetched for its place */
	public static function lacksWeather(array $place, array $weather, array $imported): bool {
		return $imported['weather'] !== [] && $weather === []
			&& EntryService::samePosition($place, $imported['place']);
	}

	/**
	 * Whether the text is already there as whole paragraphs, exactly as it is.
	 * Nothing is evened out: blank lines and spaces can mean something in
	 * Markdown, and a text added twice is seen, one left out is not. Only the
	 * kind of line break and a single one at the very end do not count.
	 */
	private static function hasBlocks(string $content, string $text): bool {
		$blocks = static fn (string $s) => "\n\n" . preg_replace('/\n$/D', '', str_replace("\r\n", "\n", $s)) . "\n\n";
		return str_contains($blocks($content), $blocks($text));
	}

	/** The second text as a new paragraph below the first, both as they are */
	private static function below(string $first, string $second): string {
		$gap = str_ends_with($first, "\n\n") ? '' : (str_ends_with($first, "\n") ? "\n" : "\n\n");
		return $first . $gap . $second;
	}

	/**
	 * A day that exists plus the imported one. Text is added below, activities
	 * are joined, mood, word and place are only filled in where there are none.
	 *
	 * @return ?array null when there is nothing to add, e.g. on a second import
	 */
	public static function merge(array $own, array $imported): ?array {
		// The questions only follow the text; alone they change nothing
		$prompts = $own['prompts'] ?? [];
		unset($own['prompts']);
		$content = $own['content'];
		if ($imported['content'] !== null) {
			if ($content === null) {
				$content = $imported['content'];
				$prompts = $imported['prompts'] ?? [];
			} elseif (!self::hasBlocks($content, $imported['content'])) {
				$content = self::below($content, $imported['content']);
				$prompts = [...$prompts, ...($imported['prompts'] ?? [])];
			}
		}
		$next = [
			'content' => $content,
			'mood' => $own['mood'] ?? $imported['mood'],
			'moodWord' => $own['moodWord'] ?? $imported['moodWord'],
			'activities' => array_values(array_unique([...$own['activities'], ...$imported['activities']])),
			'place' => $own['place'] === [] ? $imported['place'] : $own['place'],
		];
		if ($next == $own) {
			return null;
		}
		return $prompts === [] ? $next : $next + ['prompts' => $prompts];
	}
}
