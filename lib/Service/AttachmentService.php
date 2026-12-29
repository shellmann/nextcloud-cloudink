<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\Photos\PhotoDay;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Lock\LockedException;

/**
 * Photos and voice notes of a day. They are ordinary files in the user's own
 * storage, one folder per day (Cloudink/2026/2026-12-21/), so the folder is
 * the list: no table is needed, and nothing is lost with the app.
 *
 * The methods take the folders to look into, the one for new files first: what
 * was put into an earlier folder stays there.
 */
class AttachmentService {
	public const MAX_BYTES = 25 * 1024 * 1024;
	private const PER_DAY = 40;
	private const YEARS = 20;
	/** No SVG and nothing else a browser would run */
	private const KINDS = [
		'image' => ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif'],
		'audio' => ['m4a', 'mp4', 'mp3', 'ogg', 'oga', 'webm', 'wav', 'aac'],
	];

	public function __construct(
		private IRootFolder $rootFolder,
	) {
	}

	/** 'image', 'audio' or null for a file that is not accepted */
	public static function kind(string $name): ?string {
		$extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
		foreach (self::KINDS as $kind => $extensions) {
			if (in_array($extension, $extensions, true)) {
				return $kind;
			}
		}
		return null;
	}

	/** A file name without anything that could leave the folder */
	public static function cleanName(string $name): string {
		$extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
		$stem = pathinfo(str_replace('\\', '/', $name), PATHINFO_FILENAME);
		$stem = trim(preg_replace('/[\x00-\x1F\x7F\/:*?"<>|]+/u', ' ', $stem) ?? '', " .\t");
		return (mb_substr($stem, 0, 80) ?: 'file') . '.' . $extension;
	}

	/**
	 * @param list<string> $bases
	 * @return list<array{id: int, name: string, kind: string, path: string, size: int}> by name
	 */
	public function list(string $userId, array $bases, string $date): array {
		$user = $this->rootFolder->getUserFolder($userId);
		$found = [];
		foreach ($this->files($userId, $bases, $date) as $node) {
			$found[] = [
				'id' => (int)$node->getId(),
				'name' => $node->getName(),
				'kind' => self::kind($node->getName()),
				'path' => (string)$user->getRelativePath($node->getPath()),
				'size' => (int)$node->getSize(),
			];
		}
		usort($found, static fn (array $a, array $b) => strnatcasecmp($a['name'], $b['name']));
		return $found;
	}

	/**
	 * Days that have a folder, in any year. Whether files are still in it shows
	 * only when the day is listed.
	 *
	 * @param list<string> $bases
	 * @return list<string> 'Y-m-d'
	 */
	public function dates(string $userId, array $bases): array {
		$dates = [];
		$user = $this->rootFolder->getUserFolder($userId);
		foreach ($bases as $base) {
			try {
				$folder = $user->get($base);
			} catch (NotFoundException) {
				continue;
			}
			foreach ($folder instanceof Folder ? $folder->getDirectoryListing() : [] as $year) {
				if (!$year instanceof Folder || !preg_match('/^\d{4}$/', $year->getName())) {
					continue;
				}
				foreach ($year->getDirectoryListing() as $day) {
					$name = $day->getName();
					if ($day instanceof Folder && preg_match('/^\d{4}-\d{2}-\d{2}$/', $name) && str_starts_with($name, $year->getName())) {
						$dates[$name] = true;
					}
				}
			}
		}
		return array_map(strval(...), array_keys($dates));
	}

	/**
	 * A photo the day already has is not stored again: the browser sends it a
	 * second time when the answer to the first upload got lost. For a voice note
	 * only the file its own upload made counts as it, so that deleting an equal
	 * one never counts as deleting it.
	 *
	 * @param list<string> $bases
	 * @param string $name wanted file name; a taken one gets a number
	 * @param resource $content
	 * @param ?\Closure(?int): void $inFile for a voice note: told which file takes
	 * the content, as early as possible; null when it did not get there
	 * @param ?int $earlier the file an upload of this voice note made before it
	 * died, if it got to note it
	 */
	public function add(string $userId, array $bases, string $date, string $name, mixed $content, ?\Closure $inFile = null, ?int $earlier = null): void {
		if (self::kind($name) === null) {
			throw new InvalidInputException('only photos and audio can be attached');
		}
		if ($earlier !== null) {
			$this->removeCutOff($userId, $bases, $date, $earlier, $content);
		}
		$there = $inFile === null
			? $this->holds($userId, $bases, $date, $content)
			: $earlier !== null && $this->isIn($userId, $earlier, $content);
		if ($there) {
			return;
		}
		if (count($this->list($userId, $bases, $date)) >= self::PER_DAY) {
			throw new InvalidInputException('too many files for one day');
		}
		$folder = $this->dayFolder($userId, $bases[0], $date, true);
		$name = $folder->getNonExistingName(self::cleanName($name));
		// A folder shared without the right to change files takes content only at once
		if ($inFile === null || ($folder->getPermissions() & Constants::PERMISSION_UPDATE) === 0) {
			$file = $folder->newFile($name, $content);
			if ($inFile !== null) {
				$inFile((int)$file->getId());
			}
			return;
		}
		// Made empty first: which file it is, is noted before anything is in it
		$file = $folder->newFile($name);
		try {
			$inFile((int)$file->getId());
			$file->putContent($content);
		} catch (\Throwable $e) {
			// Forgotten first, so that removing the rest does not count as received
			$inFile(null);
			try {
				$file->delete();
			} catch (\Throwable) {
				// The rest stays; the upload fails with what went wrong first
			}
			// Said as when writing at once: the storage is full, for one
			throw $e instanceof GenericFileException ? new NotPermittedException($e->getMessage(), 0, $e) : $e;
		}
	}

	/**
	 * Remove the file an upload of this voice note made and did not get to fill.
	 * Only the noted one: a name and a start in common do not tell whose a file
	 * is, so what was never noted stays.
	 *
	 * @param resource $content left at its start
	 */
	private function removeCutOff(string $userId, array $bases, string $date, int $id, mixed $content): void {
		try {
			foreach ($this->files($userId, $bases, $date) as $node) {
				if ((int)$node->getId() === $id && $node->isDeletable() && self::isCutOff($node, $content)) {
					$node->delete();
					return;
				}
			}
		} catch (LockedException) {
			// The dead request's lock, until it expires: the browser keeps its copy
			throw new InvalidInputException('the recording is being stored already');
		}
	}

	/**
	 * Read from the storage: what is noted about a file cut off while it was
	 * written need not be its size.
	 *
	 * @param resource $content left at its start
	 */
	private static function isCutOff(File $file, mixed $content): bool {
		$stream = $file->fopen('rb');
		if ($stream === false) {
			return false;
		}
		$read = 0;
		$same = true;
		while ($same && ($part = fread($stream, 8192)) !== false && $part !== '') {
			$read += strlen($part);
			$same = stream_get_contents($content, strlen($part)) === $part;
		}
		fclose($stream);
		rewind($content);
		return $same && $read < fstat($content)['size'];
	}

	/**
	 * Whether this file, wherever it was moved to, holds exactly the content.
	 *
	 * @param resource $content left at its start
	 */
	private function isIn(string $userId, int $id, mixed $content): bool {
		$node = $this->rootFolder->getUserFolder($userId)->getById($id)[0] ?? null;
		$stream = $node instanceof File ? $node->fopen('rb') : false;
		if ($stream === false) {
			return false;
		}
		$same = self::hash($stream) === self::hash($content);
		fclose($stream);
		return $same;
	}

	/**
	 * Whether the day has a file with exactly this content.
	 *
	 * @param resource $content left at its start
	 */
	private function holds(string $userId, array $bases, string $date, mixed $content): bool {
		$size = fstat($content)['size'];
		$wanted = null;
		foreach ($this->files($userId, $bases, $date) as $node) {
			if ((int)$node->getSize() !== $size) {
				continue;
			}
			$wanted ??= self::hash($content);
			$stored = $node->fopen('rb');
			if ($stored === false) {
				continue;
			}
			$same = self::hash($stored) === $wanted;
			fclose($stored);
			if ($same) {
				return true;
			}
		}
		return false;
	}

	/** @param resource $stream read to the end and rewound where possible */
	public static function hash(mixed $stream): string {
		$context = hash_init('sha256');
		hash_update_stream($context, $stream);
		if (stream_get_meta_data($stream)['seekable']) {
			rewind($stream);
		}
		return hash_final($context);
	}

	/** Only files of that day can be removed; they go to the trash bin */
	public function delete(string $userId, array $bases, string $date, int $id): void {
		foreach ($this->files($userId, $bases, $date) as $node) {
			if ((int)$node->getId() === $id) {
				$node->delete();
				return;
			}
		}
		throw new InvalidInputException('file not found');
	}

	/**
	 * Attached photos of earlier years' same day, newest year first.
	 *
	 * @param list<string> $bases
	 * @return list<array{date: string, photos: list<array{id: int, name: string}>, more: int}>
	 */
	public function imagesOnThisDay(string $userId, array $bases, string $date): array {
		$result = [];
		foreach (PhotoDay::earlierYears($date, self::YEARS) as $day) {
			$images = [];
			foreach ($this->list($userId, $bases, $day) as $file) {
				if ($file['kind'] === 'image') {
					$images[] = ['id' => $file['id'], 'name' => $file['name']];
				}
			}
			if ($images !== []) {
				$result[] = ['date' => $day, 'photos' => $images, 'more' => 0];
			}
		}
		return $result;
	}

	/**
	 * The day's accepted files in all folders.
	 *
	 * @return iterable<File>
	 */
	private function files(string $userId, array $bases, string $date): iterable {
		$seen = [];
		foreach ($bases as $base) {
			foreach ($this->dayFolder($userId, $base, $date, false)?->getDirectoryListing() ?? [] as $node) {
				if ($node instanceof File && self::kind($node->getName()) !== null && !isset($seen[$node->getId()])) {
					$seen[$node->getId()] = true;
					yield $node;
				}
			}
		}
	}

	private function dayFolder(string $userId, string $base, string $date, bool $create): ?Folder {
		$folder = $this->rootFolder->getUserFolder($userId);
		foreach ([...explode('/', $base), substr($date, 0, 4), $date] as $part) {
			try {
				$node = $folder->get($part);
			} catch (NotFoundException) {
				if (!$create) {
					return null;
				}
				$node = $folder->newFolder($part);
			}
			if (!$node instanceof Folder) {
				if (!$create) {
					return null;
				}
				throw new InvalidInputException('a file is in the way of the folder');
			}
			$folder = $node;
		}
		return $folder;
	}
}
