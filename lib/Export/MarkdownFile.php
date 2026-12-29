<?php

declare(strict_types=1);

namespace OCA\Cloudink\Export;

/** One day as a Markdown file with its mood in the front matter */
class MarkdownFile {
	public static function path(string $date): string {
		return substr($date, 0, 4) . '/' . $date . '.md';
	}

	/**
	 * Read such a file again. A Markdown file named after its date but without
	 * front matter counts as text only.
	 *
	 * @return array{date: string, content: ?string, mood: mixed, moodWord: mixed, activities: mixed, place: mixed, weather: mixed}|null
	 *   null when the name is no date; the values are unchecked
	 */
	public static function parse(string $path, string $data): ?array {
		if (!preg_match('~(?:^|/)(\d{4}-\d{2}-\d{2})\.md$~D', $path, $name)) {
			return null;
		}
		$data = preg_replace('/^\xEF\xBB\xBF/', '', $data) ?? $data;
		// A header with Windows line breaks: the whole file was written like that
		if (str_starts_with($data, "---\r\n")) {
			$data = str_replace("\r\n", "\n", $data);
		}
		$fields = [];
		if (preg_match('/^---\n(.*?)\n---(?:\n|$)/s', $data, $front) && self::isFrontMatter($front[1])) {
			foreach (explode("\n", $front[1]) as $line) {
				if (preg_match('/^([a-z_]+):\s*(.*)$/D', $line, $field)) {
					// Written as JSON; anything else is taken as it stands
					$value = json_decode($field[2], true);
					$fields[$field[1]] = $value ?? $field[2];
				}
			}
			$data = substr($data, strlen($front[0]));
			// Exactly the line breaks content() put around the text
			if (str_starts_with($data, "\n")) {
				$data = preg_replace('/\n$/D', '', substr($data, 1)) ?? '';
			}
		}
		// Anything else stays as it is: blank lines and spaces can mean something
		$content = $data;
		return [
			'date' => $name[1],
			'content' => $content === '' ? null : $content,
			'mood' => $fields['mood'] ?? null,
			'moodWord' => $fields['mood_word'] ?? null,
			'activities' => $fields['activities'] ?? [],
			'place' => $fields['place'] ?? [],
			'weather' => $fields['weather'] ?? [],
			'prompts' => $fields['prompts'] ?? [],
		];
	}

	/**
	 * Two horizontal rules around some text look the same from outside, so every
	 * line must read like YAML: a key in small letters, its indented or listed
	 * values, or a comment. Anything else stays part of the text.
	 */
	private static function isFrontMatter(string $block): bool {
		$key = '[a-z_][A-Za-z0-9_-]*:(?:[ \t].*)?';
		$lines = explode("\n", $block);
		if (!preg_match('/^' . $key . '$/D', $lines[0])) {
			return false;
		}
		foreach ($lines as $line) {
			if (!preg_match('/^(?:' . $key . '|[ \t].*|- .*|#.*)?$/D', $line)) {
				return false;
			}
		}
		return true;
	}

	/**
	 * @param string[] $activities ids, see settings.json in the export
	 * @param array{lat?: float, lon?: float, name?: string} $place
	 * @param array{code?: int, max?: float, min?: float} $weather
	 * @param string[] $prompts questions the app put into the text
	 */
	public static function content(
		string $date,
		?int $mood,
		?string $moodWord,
		?string $text,
		array $activities = [],
		array $place = [],
		array $weather = [],
		array $prompts = [],
	): string {
		// JSON strings, lists and objects are valid YAML
		$json = static fn (mixed $value) => json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
		$head = ['date: ' . $date];
		if ($mood !== null) {
			$head[] = 'mood: ' . $mood;
		}
		if ($moodWord !== null) {
			$head[] = 'mood_word: ' . $json($moodWord);
		}
		foreach (['activities' => $activities, 'place' => $place, 'weather' => $weather, 'prompts' => $prompts] as $key => $value) {
			if ($value !== []) {
				$head[] = $key . ': ' . $json($value);
			}
		}
		$body = $text === null ? '' : "\n" . $text . "\n";
		return "---\n" . implode("\n", $head) . "\n---\n" . $body;
	}
}
