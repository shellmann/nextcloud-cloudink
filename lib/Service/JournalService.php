<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\Db\EntryMapper;
use OCA\Cloudink\Text\Markdown;
use Psr\Log\LoggerInterface;

/**
 * The days of the journal, newest first, a page at a time: every day with an
 * entry or with attached files, with its photos. The list, the photo overview
 * and the calendar are all built from it.
 */
class JournalService {
	public const MAX_LIMIT = 62;
	private const PHOTOS_PER_DAY = 8;
	/** So that a day with very many photos cannot crowd out the others */
	private const SEARCH_DAYS = 10;

	public function __construct(
		private EntryMapper $mapper,
		private AttachmentService $attachments,
		private PhotoService $photos,
		private SettingsService $settings,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * @param string $before 'Y-m-d', only earlier days; '' starts with the newest
	 * @param bool $folder false: only attached photos, without searching the photo folder
	 * @return array{days: list<array<string, mixed>>, next: ?string} next is the
	 * `before` of the following page, null on the last one
	 */
	public function page(string $userId, string $before, int $limit, bool $folder = true): array {
		$before = $before === '' ? '' : EntryService::validDate($before);
		$limit = max(1, min($limit, self::MAX_LIMIT));
		$settings = $this->settings->get($userId);
		$folders = $this->settings->attachmentFolders($userId);

		$entries = [];
		foreach ($this->mapper->findBefore($userId, $before, $limit + 1) as $entry) {
			$entries[$entry->getEntryDate()] = $entry;
		}
		$withFiles = $this->orNone(fn () => $this->attachments->dates($userId, $folders));
		['dates' => $dates, 'next' => $next] = self::pick(array_keys($entries), $withFiles, $before, $limit);

		$days = $this->daysOf($userId, $folders, $folder ? $settings['photoFolder'] : null, $dates, $entries);
		return ['days' => $days, 'next' => $next];
	}

	/**
	 * Certain days, for the places on the map.
	 *
	 * @param list<string> $dates 'Y-m-d', at most MAX_LIMIT are looked at
	 * @param bool $folder false: only attached photos, without searching the photo folder
	 * @return array{days: list<array<string, mixed>>} newest first
	 */
	public function days(string $userId, array $dates, bool $folder = true): array {
		$dates = array_values(array_unique(array_map(EntryService::validDate(...), array_slice($dates, 0, self::MAX_LIMIT))));
		rsort($dates, SORT_STRING);
		$entries = [];
		foreach ($dates as $date) {
			$entry = $this->mapper->findByDate($userId, $date);
			if ($entry !== null) {
				$entries[$date] = $entry;
			}
		}
		$folders = $this->settings->attachmentFolders($userId);
		$photoFolder = $folder ? $this->settings->get($userId)['photoFolder'] : null;
		return ['days' => $this->daysOf($userId, $folders, $photoFolder, $dates, $entries)];
	}

	/**
	 * @param list<string> $folders where attachments are
	 * @param ?string $photoFolder null: attached photos only
	 * @param list<string> $dates
	 * @param array<string, \OCA\Cloudink\Db\Entry> $entries by date
	 * @return list<array<string, mixed>>
	 */
	private function daysOf(string $userId, array $folders, ?string $photoFolder, array $dates, array $entries): array {
		$files = $this->filesOf($userId, $folders, $photoFolder, $dates);

		$days = [];
		foreach ($dates as $date) {
			$entry = $entries[$date] ?? null;
			$found = $files[$date] ?? ['photos' => [], 'more' => 0, 'recordings' => 0];
			// A day folder whose files are gone is no day of the journal
			if ($entry === null && $found['photos'] === [] && $found['recordings'] === 0) {
				continue;
			}
			$days[] = [
				'date' => $date,
				'mood' => $entry?->getMood(),
				'moodWord' => $entry?->getMoodWord(),
				'place' => $entry?->placeData()['name'] ?? '',
			] + Markdown::titleAndExcerpt($entry?->getContent() ?? '') + $found;
		}
		return $days;
	}

	/**
	 * The dates of one page out of the days with an entry and those with files.
	 *
	 * @param string[] $entryDates the newest $limit + 1 before $before
	 * @param string[] $fileDates all of them
	 * @return array{dates: list<string>, next: ?string}
	 */
	public static function pick(array $entryDates, array $fileDates, string $before, int $limit): array {
		if ($before !== '') {
			$fileDates = array_filter($fileDates, static fn (string $date) => $date < $before);
		}
		$dates = array_values(array_unique([...$entryDates, ...$fileDates]));
		rsort($dates, SORT_STRING);
		$page = array_slice($dates, 0, $limit);
		return ['dates' => $page, 'next' => count($dates) > $limit ? $page[$limit - 1] : null];
	}

	/**
	 * Attached photos first, then those of the photo folder; null leaves that out.
	 * Voice notes are only counted.
	 *
	 * @param list<string> $folders
	 * @param list<string> $dates
	 * @return array<string, array{photos: list<array{id: int, name: string}>, more: int, recordings: int}>
	 */
	private function filesOf(string $userId, array $folders, ?string $photoFolder, array $dates): array {
		$result = [];
		$attached = [];
		foreach ($dates as $date) {
			$result[$date] = ['photos' => [], 'more' => 0, 'recordings' => 0];
			$files = $this->orNone(fn () => $this->attachments->list($userId, $folders, $date));
			foreach ($files as $file) {
				if ($file['kind'] === 'image') {
					$result[$date]['photos'][] = ['id' => $file['id'], 'name' => $file['name']];
					$attached[] = $file['id'];
				} elseif ($file['kind'] === 'audio') {
					$result[$date]['recordings']++;
				}
			}
		}
		foreach (array_chunk($photoFolder === null ? [] : $dates, self::SEARCH_DAYS) as $chunk) {
			foreach ($this->orNone(fn () => $this->photos->takenOn($userId, $photoFolder, $chunk, $attached)) as $day) {
				$result[$day['date']]['photos'] = [...$result[$day['date']]['photos'], ...$day['photos']];
				$result[$day['date']]['more'] = $day['more'];
			}
		}
		foreach ($result as &$day) {
			$day['more'] += max(0, count($day['photos']) - self::PHOTOS_PER_DAY);
			$day['photos'] = array_slice($day['photos'], 0, self::PHOTOS_PER_DAY);
		}
		return $result;
	}

	/** A problem with the files must not hide the entries */
	private function orNone(callable $files): array {
		try {
			return $files();
		} catch (\Throwable $e) {
			$this->logger->warning('Cloudink: could not look for photos', ['exception' => $e]);
			return [];
		}
	}
}
