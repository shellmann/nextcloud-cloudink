<?php

declare(strict_types=1);

namespace OCA\Cloudink\Photos;

/** Which day a photo belongs to */
class PhotoDay {
	/**
	 * The camera's own clock (EXIF "2025:12:21 00:30:00") says which day it
	 * was for the person; the stored timestamp is only the fallback.
	 */
	public static function of(mixed $exifDateTime, int $timestamp): string {
		if (is_string($exifDateTime) && preg_match('/^(\d{4}):(\d{2}):(\d{2}) /', $exifDateTime, $m) === 1
			&& checkdate((int)$m[2], (int)$m[3], (int)$m[1])) {
			return $m[1] . '-' . $m[2] . '-' . $m[3];
		}
		return gmdate('Y-m-d', $timestamp);
	}

	/**
	 * The same month and day in earlier years, newest first. 29 February only
	 * exists in leap years.
	 *
	 * @return string[]
	 */
	public static function earlierYears(string $date, int $years): array {
		[$year, $month, $day] = array_map('intval', explode('-', $date));
		$days = [];
		for ($y = $year - 1; $y >= $year - $years; $y--) {
			if (checkdate($month, $day, $y)) {
				$days[] = sprintf('%04d-%02d-%02d', $y, $month, $day);
			}
		}
		return $days;
	}
}
