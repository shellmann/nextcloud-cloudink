<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

/** Checks for the user's own activities and writing prompts */
class Lists {
	public const MAX_ACTIVITY_COUNT = 60;
	public const MAX_TEMPLATES = 20;
	public const MAX_QUESTIONS = 20;
	public const MAX_DAILY_QUESTIONS = 100;

	/** The writing prompts that come with the app; their texts are in the app */
	public const BUILT_IN_TEMPLATES = ['five-minutes', 'gratitude', 'week'];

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
	 * The user's own writing prompts, and what was changed about the built-in
	 * ones: there an empty title or no questions stand for the app's own, and a
	 * removed one is hidden.
	 *
	 * @return list<array{id: string, title: string, questions: list<string>, hidden?: bool}>
	 */
	public static function templates(mixed $list): array {
		if (!is_array($list) || count($list) > self::MAX_TEMPLATES + count(self::BUILT_IN_TEMPLATES)) {
			throw new InvalidInputException('invalid templates');
		}
		$clean = [];
		foreach ($list as $item) {
			$id = is_array($item) ? ($item['id'] ?? null) : null;
			if (!is_string($id) || !preg_match(EntryService::ACTIVITY_ID, $id) || !is_array($item['questions'] ?? null)) {
				throw new InvalidInputException('invalid template');
			}
			$questions = self::questions($item['questions']);
			$title = self::line($item['title'] ?? '', 40);
			$builtIn = in_array($id, self::BUILT_IN_TEMPLATES, true);
			if ((!$builtIn && ($title === '' || $questions === [])) || count($questions) > self::MAX_QUESTIONS) {
				throw new InvalidInputException('a template needs a title and 1 to 20 questions');
			}
			$clean[$id] = ['id' => $id, 'title' => $title, 'questions' => $questions]
				+ ($builtIn ? ['hidden' => (bool)($item['hidden'] ?? false)] : []);
		}
		if (count(array_diff(array_keys($clean), self::BUILT_IN_TEMPLATES)) > self::MAX_TEMPLATES) {
			throw new InvalidInputException('too many templates');
		}
		return array_values($clean);
	}

	/**
	 * The user's own questions of the day; none means the ones of the app.
	 *
	 * @return list<string>
	 */
	public static function dailyQuestions(mixed $list): array {
		$questions = is_array($list) ? self::questions($list) : null;
		if ($questions === null || count($questions) > self::MAX_DAILY_QUESTIONS) {
			throw new InvalidInputException('1 to 100 questions of the day');
		}
		return $questions;
	}

	/**
	 * @return list<string> without empty ones
	 */
	private static function questions(array $list): array {
		// Questions are written in bold, so they cannot contain that mark
		return array_values(array_filter(array_map(
			static fn (mixed $q) => str_replace('**', '', self::line($q, 200)),
			$list,
		), static fn (string $q) => $q !== ''));
	}

	/**
	 * Add the items whose id is not yet in the list. What the user has stays as
	 * it is, and an item that does not pass the check is left out.
	 *
	 * @param list<array> $own
	 * @param callable(array): array $check one of activities() and templates()
	 * @param list<string> $free ids that do not count towards $max
	 * @return list<array>
	 */
	public static function addMissing(array $own, mixed $imported, int $max, callable $check, array $free = []): array {
		$ids = array_column($own, 'id');
		foreach (is_array($imported) ? $imported : [] as $item) {
			try {
				$clean = $check([$item]);
			} catch (InvalidInputException) {
				continue;
			}
			$id = $clean[0]['id'];
			if (in_array($id, $ids, true)
				|| (!in_array($id, $free, true) && count(array_diff($ids, $free)) >= $max)) {
				continue;
			}
			$own[] = $clean[0];
			$ids[] = $id;
		}
		return $own;
	}

	/**
	 * What imported lists add to the user's own: per list the whole new list and
	 * how many of its items are new. For the templates also how many built-in
	 * ones got texts: those are completed, not new.
	 *
	 * @param array{activities: list<array>, templates: list<array>, dailyQuestions: list<string>} $own
	 * @param array<string, mixed> $imported
	 * @return array<'activities'|'templates'|'dailyQuestions', array{list: list<mixed>, added: int, completed?: int}>
	 */
	public static function withImported(array $own, array $imported): array {
		if (is_array($imported['templates'] ?? null)) {
			$imported['templates'] = self::keptInUse($imported['templates']);
		}
		$new = [];
		foreach ([
			'activities' => [self::MAX_ACTIVITY_COUNT, self::activities(...), []],
			'templates' => [self::MAX_TEMPLATES, self::templates(...), self::BUILT_IN_TEMPLATES],
		] as $key => [$max, $check, $free]) {
			$list = self::addMissing($own[$key], $imported[$key] ?? [], $max, $check, $free);
			if ($key === 'templates') {
				$list = self::withTexts($list, $imported[$key] ?? []);
			}
			$changed = array_filter($list, static fn (array $item) => !in_array($item, $own[$key], true));
			$new[$key] = ['list' => $list, 'added' => count($changed)];
			if ($key === 'templates') {
				$completed = count(array_intersect(array_column($changed, 'id'), self::BUILT_IN_TEMPLATES));
				$new[$key] = ['list' => $list, 'added' => count($changed) - $completed, 'completed' => $completed];
			}
		}
		// The questions of the day are one list: it is taken only where the user
		// has none of their own
		$questions = [];
		if ($own['dailyQuestions'] === []) {
			try {
				$questions = self::dailyQuestions($imported['dailyQuestions'] ?? []);
			} catch (InvalidInputException) {
				// Left out like any other item that does not pass
			}
		}
		$new['dailyQuestions'] = ['list' => $questions ?: $own['dailyQuestions'], 'added' => count($questions)];
		return $new;
	}

	/**
	 * A built-in prompt is there already: an import may bring other texts for
	 * it, but never take it away. So the texts of a removed one come in use,
	 * where they would otherwise be lost.
	 */
	private static function keptInUse(array $templates): array {
		$kept = [];
		foreach ($templates as $item) {
			if (is_array($item) && in_array($item['id'] ?? null, self::BUILT_IN_TEMPLATES, true)) {
				if (($item['title'] ?? '') === '' && ($item['questions'] ?? []) === []) {
					continue;
				}
				$item['hidden'] = false;
			}
			$kept[] = $item;
		}
		return $kept;
	}

	/**
	 * Of a built-in prompt only what was changed is kept, so there is room for
	 * imported texts wherever the app's own are still in use. A removed one
	 * stays removed, and has them when it is brought back.
	 *
	 * @param list<array> $own
	 * @return list<array>
	 */
	private static function withTexts(array $own, mixed $imported): array {
		foreach ($own as &$item) {
			if (!in_array($item['id'], self::BUILT_IN_TEMPLATES, true)) {
				continue;
			}
			foreach (is_array($imported) ? $imported : [] as $other) {
				if (!is_array($other) || ($other['id'] ?? null) !== $item['id']) {
					continue;
				}
				try {
					$clean = self::templates([$other])[0];
				} catch (InvalidInputException) {
					continue;
				}
				// Not ?: as a title "0" is one
				$item['title'] = $item['title'] !== '' ? $item['title'] : $clean['title'];
				$item['questions'] = $item['questions'] ?: $clean['questions'];
				break;
			}
		}
		unset($item);
		return $own;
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

	/**
	 * merge() for the writing prompts. A built-in one as it came has no item;
	 * without one to start from, the later of two changes would take back what
	 * the other changed in different fields.
	 *
	 * @param list<array> $base
	 * @param list<array> $now
	 * @param list<array> $mine
	 * @return list<array>
	 */
	public static function mergeTemplates(array $base, array $now, array $mine): array {
		$plain = array_map(
			static fn (string $id) => ['id' => $id, 'title' => '', 'questions' => [], 'hidden' => false],
			self::BUILT_IN_TEMPLATES,
		);
		$filled = static fn (array $list) => [...$list, ...array_filter(
			$plain,
			static fn (array $item) => !in_array($item['id'], array_column($list, 'id'), true),
		)];
		return array_values(array_filter(
			self::merge($filled($base), $filled($now), $filled($mine)),
			static fn (array $item) => !in_array($item, $plain, true),
		));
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
