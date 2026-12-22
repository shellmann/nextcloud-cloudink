<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

/** Checks for the user's own activities and writing prompts */
class Lists {
	public const MAX_ACTIVITY_COUNT = 60;
	public const MAX_TEMPLATES = 20;
	public const MAX_QUESTIONS = 20;

	/** Offered until the user changes the list; their names are translated in the app */
	public const DEFAULT_ACTIVITIES = [
		'sport' => '🏃',
		'friends' => '👥',
		'family' => '🏠',
		'outdoors' => '🌳',
		'work' => '💼',
		'reading' => '📖',
		'creative' => '🎨',
		'rest' => '🛋️',
	];

	/** @return list<array{id: string, icon: string, name: string, hidden: bool}> */
	public static function defaultActivities(): array {
		$list = [];
		foreach (self::DEFAULT_ACTIVITIES as $id => $icon) {
			$list[] = ['id' => $id, 'icon' => $icon, 'name' => '', 'hidden' => false];
		}
		return $list;
	}

	/**
	 * Removed activities stay in the list as hidden, so that older entries
	 * still know their names.
	 *
	 * @return list<array{id: string, icon: string, name: string, hidden: bool}>
	 */
	public static function activities(mixed $list): array {
		if (!is_array($list) || count($list) > self::MAX_ACTIVITY_COUNT) {
			throw new InvalidInputException('invalid activities');
		}
		$clean = [];
		foreach ($list as $item) {
			$id = is_array($item) ? ($item['id'] ?? null) : null;
			if (!is_string($id) || !preg_match(EntryService::ACTIVITY_ID, $id)) {
				throw new InvalidInputException('invalid activity');
			}
			$name = self::line($item['name'] ?? '', 30);
			// Only the built-in ones have a name of their own
			if ($name === '' && !isset(self::DEFAULT_ACTIVITIES[$id])) {
				throw new InvalidInputException('an activity needs a name');
			}
			$clean[$id] = [
				'id' => $id,
				'icon' => self::line($item['icon'] ?? '', 8),
				'name' => $name,
				'hidden' => (bool)($item['hidden'] ?? false),
			];
		}
		return array_values($clean);
	}

	/**
	 * @return list<array{id: string, title: string, questions: list<string>}>
	 */
	public static function templates(mixed $list): array {
		if (!is_array($list) || count($list) > self::MAX_TEMPLATES) {
			throw new InvalidInputException('invalid templates');
		}
		$clean = [];
		foreach ($list as $item) {
			$id = is_array($item) ? ($item['id'] ?? null) : null;
			if (!is_string($id) || !preg_match(EntryService::ACTIVITY_ID, $id) || !is_array($item['questions'] ?? null)) {
				throw new InvalidInputException('invalid template');
			}
			// Questions are written in bold, so they cannot contain that mark
			$questions = array_values(array_filter(array_map(
				static fn (mixed $q) => str_replace('**', '', self::line($q, 200)),
				$item['questions'],
			), static fn (string $q) => $q !== ''));
			$title = self::line($item['title'] ?? '', 40);
			if ($title === '' || $questions === [] || count($questions) > self::MAX_QUESTIONS) {
				throw new InvalidInputException('a template needs a title and 1 to 20 questions');
			}
			$clean[$id] = ['id' => $id, 'title' => $title, 'questions' => $questions];
		}
		return array_values($clean);
	}

	/**
	 * Add the items whose id is not yet in the list. What the user has stays as
	 * it is, and an item that does not pass the check is left out.
	 *
	 * @param list<array> $own
	 * @param callable(array): array $check one of activities() and templates()
	 * @return list<array>
	 */
	public static function addMissing(array $own, mixed $imported, int $max, callable $check): array {
		$ids = array_column($own, 'id');
		foreach (is_array($imported) ? $imported : [] as $item) {
			if (count($own) >= $max) {
				break;
			}
			try {
				$clean = $check([$item]);
			} catch (InvalidInputException) {
				continue;
			}
			if (!in_array($clean[0]['id'], $ids, true)) {
				$own[] = $clean[0];
				$ids[] = $clean[0]['id'];
			}
		}
		return $own;
	}

	/**
	 * What imported lists add to the user's own: per list the whole new list and
	 * how many of its items are new.
	 *
	 * @param array{activities: list<array>, templates: list<array>} $own
	 * @param array<string, mixed> $imported
	 * @return array<'activities'|'templates', array{list: list<array>, added: int}>
	 */
	public static function withImported(array $own, array $imported): array {
		$new = [];
		foreach ([
			'activities' => [self::MAX_ACTIVITY_COUNT, self::activities(...)],
			'templates' => [self::MAX_TEMPLATES, self::templates(...)],
		] as $key => [$max, $check]) {
			$list = self::addMissing($own[$key], $imported[$key] ?? [], $max, $check);
			$new[$key] = ['list' => $list, 'added' => count($list) - count($own[$key])];
		}
		return $new;
	}

	/**
	 * What was changed since `$base`, applied to the list as it is now, so that
	 * two tabs or devices keep what each of them added or edited. Where both
	 * changed the same field, the later save wins. A removal gives way to an
	 * edit made elsewhere.
	 *
	 * @param list<array> $base the list the change started from
	 * @param list<array> $now the list as it is stored
	 * @param list<array> $mine the changed list
	 * @return list<array> in the order of $now, then what is new
	 */
	public static function merge(array $base, array $now, array $mine): array {
		$base = array_column($base, null, 'id');
		$now = array_column($now, null, 'id');
		$mine = array_column($mine, null, 'id');
		$result = [];
		foreach ($now as $id => $item) {
			if (!isset($base[$id])) {
				// Added elsewhere, or by an earlier save whose answer got lost
				$result[] = ($mine[$id] ?? []) + $item;
			} elseif (!isset($mine[$id])) {
				if ($item !== $base[$id]) {
					$result[] = $item;
				}
			} else {
				foreach ($mine[$id] as $field => $value) {
					if ($value !== ($base[$id][$field] ?? null)) {
						$item[$field] = $value;
					}
				}
				$result[] = $item;
			}
		}
		foreach ($mine as $id => $item) {
			// New, or edited here and removed elsewhere
			if (!isset($now[$id]) && $item !== ($base[$id] ?? null)) {
				$result[] = $item;
			}
		}
		return $result;
	}

	/** A folder inside the user's files, never the files as a whole */
	public static function folder(mixed $path): string {
		$parts = is_string($path) ? array_values(array_filter(explode('/', $path), static fn (string $p) => $p !== '')) : [];
		foreach ($parts as $part) {
			if ($part === '.' || $part === '..' || preg_match('/[\\x00-\\x1F\\\\]/', $part)) {
				throw new InvalidInputException('invalid folder');
			}
		}
		if ($parts === []) {
			throw new InvalidInputException('choose a folder');
		}
		return implode('/', $parts);
	}

	private static function line(mixed $value, int $length): string {
		if (!is_string($value)) {
			return '';
		}
		return mb_substr(trim(preg_replace('/[\\x00-\\x1F\\x7F]+/u', ' ', $value) ?? ''), 0, $length);
	}
}
