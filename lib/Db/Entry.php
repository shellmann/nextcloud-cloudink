<?php

declare(strict_types=1);

namespace OCA\Cloudink\Db;

use JsonSerializable;
use OCA\Cloudink\Text\Markdown;
use OCP\AppFramework\Db\Entity;

/**
 * @method string getUserId()
 * @method void setUserId(string $userId)
 * @method string getEntryDate()
 * @method void setEntryDate(string $entryDate)
 * @method ?string getContent()
 * @method void setContent(?string $content)
 * @method ?int getMood()
 * @method void setMood(?int $mood)
 * @method ?string getMoodWord()
 * @method void setMoodWord(?string $moodWord)
 * @method ?string getActivities()
 * @method void setActivities(?string $activities)
 * @method ?string getPlace()
 * @method void setPlace(?string $place)
 * @method ?string getPrompts()
 * @method void setPrompts(?string $prompts)
 * @method ?string getWeather()
 * @method void setWeather(?string $weather)
 * @method ?int getRevision()
 * @method void setRevision(?int $revision)
 * @method int getCreatedAt()
 * @method void setCreatedAt(int $createdAt)
 * @method int getUpdatedAt()
 * @method void setUpdatedAt(int $updatedAt)
 */
class Entry extends Entity implements JsonSerializable {
	// Nullable defaults on purpose: Nextcloud's Entity only writes fields whose
	// value differs from the default, so a real value is never skipped on insert.
	protected ?string $userId = null;
	protected ?string $entryDate = null;
	protected ?string $content = null;
	protected ?int $mood = null;
	protected ?string $moodWord = null;
	protected ?string $activities = null;
	protected ?string $place = null;
	// Questions the app put into the text; they alone do not fill a day
	protected ?string $prompts = null;
	protected ?string $weather = null;
	// Raised with every write, see EntryMapper::updateIfUnchanged()
	protected ?int $revision = null;
	protected ?int $createdAt = null;
	protected ?int $updatedAt = null;

	public function __construct() {
		$this->addType('id', 'integer');
		$this->addType('mood', 'integer');
		$this->addType('revision', 'integer');
		$this->addType('createdAt', 'integer');
		$this->addType('updatedAt', 'integer');
	}

	/**
	 * Changes whenever something the user entered changes. Derived from it, so
	 * no column is needed; a day without an entry has the version ''. The
	 * weather is fetched, not entered, and stays out.
	 *
	 * @param string[] $activities
	 * @param array{lat?: float, lon?: float, name?: string, pin?: array{lat: float, lon: float}, auto?: bool} $place
	 * @param string[] $prompts
	 */
	public static function versionOf(?string $content, ?int $mood, ?string $moodWord, array $activities = [], array $place = [], array $prompts = []): string {
		$parts = [$content ?? '', $mood, $moodWord ?? ''];
		// Only when present, so versions of older entries stay as they were
		if ($activities !== [] || $place !== []) {
			sort($activities);
			$parts[] = $activities;
			$parts[] = [$place['lat'] ?? null, $place['lon'] ?? null, $place['name'] ?? ''];
			// Whether the name was looked up decides if it may be replaced
			if (isset($place['auto'])) {
				$parts[] = $place['auto'];
			}
			// A pin that waits for a yes is a decision of its own
			if (isset($place['pin'])) {
				$parts[] = ['pin' => [$place['pin']['lat'], $place['pin']['lon']]];
			}
		}
		// Whether a line was put there by the app decides if it counts, so a
		// page that does not know it is stale. Added only when there are any
		if (($content ?? '') !== '' && $prompts !== []) {
			sort($prompts);
			$parts[] = ['prompts' => $prompts];
		}
		return md5((string)json_encode($parts, JSON_INVALID_UTF8_SUBSTITUTE));
	}

	public function version(): string {
		return self::versionOf($this->content, $this->mood, $this->moodWord, $this->activityList(), $this->placeData(), $this->promptList());
	}

	/** @return string[] */
	public function activityList(): array {
		return self::decode($this->activities);
	}

	/** @return array{lat?: float, lon?: float, name?: string} empty without a place */
	public function placeData(): array {
		return self::decode($this->place);
	}

	/** @return string[] */
	public function promptList(): array {
		return self::decode($this->prompts);
	}

	/** @return array{code?: int, max?: float, min?: float} empty without weather */
	public function weatherData(): array {
		return self::decode($this->weather);
	}

	/**
	 * The weather as far as it belongs to the day: what was fetched for a pin
	 * that waits for a yes is kept, but not shown or counted.
	 *
	 * @return array{code?: int, max?: float, min?: float}
	 */
	public function shownWeather(): array {
		return self::pinAside($this->placeData()) ? [] : $this->weatherData();
	}

	/** Whether the place has another name and its pin waits for a yes */
	public static function pinAside(array $place): bool {
		return isset($place['pin']) && !isset($place['lat']);
	}

	private static function decode(?string $json): array {
		$value = $json === null ? null : json_decode($json, true);
		return is_array($value) ? $value : [];
	}

	public function jsonSerialize(): array {
		return [
			'date' => $this->entryDate,
			'content' => $this->content ?? '',
			'mood' => $this->mood,
			'moodWord' => $this->moodWord,
			'activities' => $this->activityList(),
			'place' => $this->placeData() ?: null,
			'prompts' => $this->promptList(),
			'weather' => $this->shownWeather() ?: null,
			'version' => $this->version(),
			'createdAt' => $this->createdAt,
			'updatedAt' => $this->updatedAt,
		];
	}

	/**
	 * Short version for lists and the calendar: no full text, only the start.
	 */
	public function toSummary(int $excerptLength = 140): array {
		$text = Markdown::toPlain($this->content ?? '');
		if (mb_strlen($text) > $excerptLength) {
			$text = rtrim(mb_substr($text, 0, $excerptLength - 1)) . '…';
		}
		return [
			'date' => $this->entryDate,
			'mood' => $this->mood,
			'moodWord' => $this->moodWord,
			'activities' => $this->activityList(),
			'excerpt' => $text,
		];
	}

	/**
	 * Search result: like the summary, with the text around the match.
	 *
	 * @param string[] $words searched words
	 */
	public function toHit(array $words): array {
		return [
			'date' => $this->entryDate,
			'mood' => $this->mood,
			'moodWord' => $this->moodWord,
			'excerpt' => Markdown::excerptAround(Markdown::toPlain($this->content ?? ''), $words),
		];
	}
}
