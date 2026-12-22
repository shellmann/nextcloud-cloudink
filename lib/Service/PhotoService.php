<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OC\Files\Search\SearchBinaryOperator;
use OC\Files\Search\SearchComparison;
use OC\Files\Search\SearchQuery;
use OCA\Cloudink\Photos\PhotoDay;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\Files\Search\ISearchBinaryOperator;
use OCP\Files\Search\ISearchComparison;
use OCP\FilesMetadata\IMetadataQuery;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/**
 * Photos of certain days, from the folder chosen in the settings.
 * The capture date is the one Nextcloud (Photos app) keeps for each image.
 */
class PhotoService {
	private const DATE_KEY = 'photos-original_date_time';
	private const EXIF_KEY = 'photos-exif';
	private const YEARS = 20;
	private const PER_DAY = 8;
	private const MAX_FILES = 1000;
	/** Widest difference between a camera's clock and UTC */
	private const ZONE_SECONDS = 14 * 3600;

	public function __construct(
		private IRootFolder $rootFolder,
		private IUserManager $userManager,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * The chosen folder as a path inside the user's files, or null if it is none.
	 */
	public function folder(string $userId, string $path): ?Folder {
		try {
			$node = $this->rootFolder->getUserFolder($userId)->get($path);
		} catch (NotFoundException) {
			return null;
		}
		return $node instanceof Folder ? $node : null;
	}

	/**
	 * @param int[] $exclude file ids shown elsewhere
	 * @return list<array{date: string, photos: list<array{id: int, name: string}>, more: int}> newest first
	 */
	public function onThisDay(string $userId, string $path, string $date, array $exclude = []): array {
		return $this->takenOn($userId, $path, PhotoDay::earlierYears($date, self::YEARS), $exclude);
	}

	/**
	 * @param string[] $days 'Y-m-d'
	 * @param int[] $exclude file ids shown elsewhere: left out before counting
	 * @param bool $all every photo of a day instead of the first few
	 * @return list<array{date: string, photos: list<array{id: int, name: string}>, more: int}> newest first
	 */
	public function takenOn(string $userId, string $path, array $days, array $exclude = [], bool $all = false): array {
		$user = $this->userManager->get($userId);
		$folder = $path === '' ? null : $this->folder($userId, $path);
		if ($user === null || $folder === null || $days === []) {
			return [];
		}

		$ranges = array_map(function (string $day) {
			$start = (new \DateTimeImmutable($day . ' 00:00:00 UTC'))->getTimestamp();
			return new SearchBinaryOperator(ISearchBinaryOperator::OPERATOR_AND, [
				new SearchComparison(ISearchComparison::COMPARE_GREATER_THAN_EQUAL, self::DATE_KEY, $start - self::ZONE_SECONDS, IMetadataQuery::EXTRA),
				new SearchComparison(ISearchComparison::COMPARE_LESS_THAN, self::DATE_KEY, $start + 86400 + self::ZONE_SECONDS, IMetadataQuery::EXTRA),
			]);
		}, $days);
		$query = new SearchQuery(
			new SearchBinaryOperator(ISearchBinaryOperator::OPERATOR_AND, [
				new SearchComparison(ISearchComparison::COMPARE_LIKE, 'mimetype', 'image/%'),
				new SearchBinaryOperator(ISearchBinaryOperator::OPERATOR_OR, $ranges),
			]),
			self::MAX_FILES,
			0,
			[],
			$user,
		);

		try {
			$files = $folder->search($query);
		} catch (\InvalidArgumentException $e) {
			// No image has a capture date yet, so there is nothing to search in
			$this->logger->debug('Cloudink: photo dates are not searchable', ['exception' => $e]);
			return [];
		}

		$found = [];
		$excluded = array_flip($exclude);
		foreach ($files as $file) {
			if (isset($excluded[(int)$file->getId()])) {
				continue;
			}
			$metadata = $file->getMetadata();
			$timestamp = (int)($metadata[self::DATE_KEY] ?? 0);
			$day = PhotoDay::of($metadata[self::EXIF_KEY]['DateTimeOriginal'] ?? null, $timestamp);
			if (in_array($day, $days, true)) {
				$found[$day][] = ['id' => (int)$file->getId(), 'name' => $file->getName(), 'time' => $timestamp];
			}
		}
		krsort($found);

		$result = [];
		foreach ($found as $day => $photos) {
			usort($photos, static fn (array $a, array $b) => $a['time'] <=> $b['time']);
			$shown = $all ? count($photos) : self::PER_DAY;
			$result[] = [
				'date' => (string)$day,
				'photos' => array_map(
					static fn (array $p) => ['id' => $p['id'], 'name' => $p['name']],
					array_slice($photos, 0, $shown),
				),
				'more' => max(0, count($photos) - $shown),
			];
		}
		return $result;
	}
}
