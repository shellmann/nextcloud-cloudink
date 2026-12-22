<?php

declare(strict_types=1);

namespace OCA\Cloudink\Text;

/**
 * Entries are stored as Markdown (Nextcloud Text). Lists and search results
 * show the words only.
 */
class Markdown {

	public static function toPlain(string $markdown): string {
		// Keep escaped characters (\*, \_ ...) out of the way of the rules below
		$escaped = [];
		$text = preg_replace_callback('/\\\\([\\\\`*_{}\[\]()#+\-.!>~=|<])/', static function (array $m) use (&$escaped): string {
			$escaped[] = $m[1];
			return "\x01" . (count($escaped) - 1) . "\x01";
		}, $markdown) ?? $markdown;

		$rules = [
			'/&nbsp;/' => ' ',
			'/<br\s*\/?>/i' => ' ',
			// code fences and callout markers
			'/^\s*(```|~~~|:::).*$/m' => '',
			// table separator lines and horizontal rules
			'/^\s*\|?[\s:|]*-{3,}[\s:|\-]*$/m' => '',
			'/^\s*([*_])(\s*\1){2,}\s*$/m' => '',
			// quotes, headings, list bullets, numbers and checkboxes
			'/^\s*(>\s*)+/m' => '',
			'/^\s*#{1,6}\s+/m' => '',
			'/^\s*([-*+]|\d+[.)])(\s+|$)/m' => '',
			'/^\s*\[[ xX]\]\s*/m' => '',
			// images and links keep their label
			'/!?\[([^\]]*)\]\([^)]*\)/' => '$1',
			'/<(https?:\/\/[^>]+)>/' => '$1',
			// bold, underline, italic, strike, highlight, code
			'/(\*\*|~~|==)(.+?)\1/' => '$2',
			'/(?<![\p{L}\p{N}])__(.+?)__(?![\p{L}\p{N}])/u' => '$1',
			'/\*([^*\n]+)\*/' => '$1',
			'/(?<![\p{L}\p{N}])_([^_\n]+)_(?![\p{L}\p{N}])/u' => '$1',
			'/`([^`\n]*)`/' => '$1',
			// table cells
			'/\|/' => ' ',
		];
		foreach ($rules as $pattern => $replacement) {
			$text = preg_replace($pattern, $replacement, $text) ?? $text;
		}

		$text = preg_replace_callback('/\x01(\d+)\x01/', static fn (array $m): string => $escaped[(int)$m[1]] ?? '', $text) ?? $text;
		return trim(preg_replace('/\s+/u', ' ', $text) ?? $text);
	}

	private const TITLE_LENGTH = 70;

	/**
	 * A short first line that has more below it serves as the title of a day in
	 * the list; otherwise there is none.
	 *
	 * @return array{title: string, excerpt: string}
	 */
	public static function titleAndExcerpt(string $markdown, int $length = 180): array {
		$lines = preg_split('/\R/', trim($markdown), 2) ?: [''];
		$title = self::toPlain($lines[0]);
		$excerpt = self::toPlain($lines[1] ?? '');
		if ($excerpt === '' || mb_strlen($title) > self::TITLE_LENGTH) {
			$title = '';
			$excerpt = self::toPlain($markdown);
		}
		if (mb_strlen($excerpt) > $length) {
			$excerpt = rtrim(mb_substr($excerpt, 0, $length - 1)) . '…';
		}
		return ['title' => $title, 'excerpt' => $excerpt];
	}

	/**
	 * Part of a plain text around the first of the searched words.
	 *
	 * @param string[] $words
	 */
	public static function excerptAround(string $plain, array $words, int $length = 200): string {
		$first = null;
		foreach ($words as $word) {
			$at = mb_stripos($plain, $word);
			if ($at !== false && ($first === null || $at < $first)) {
				$first = $at;
			}
		}
		$total = mb_strlen($plain);
		// Some words of context before the match, without running past the end
		$start = max(0, min(($first ?? 0) - (int)($length / 3), $total - $length));
		$excerpt = trim(mb_substr($plain, $start, $length));
		return ($start > 0 ? '…' : '') . $excerpt . ($start + $length < $total ? '…' : '');
	}
}
