<?php

declare(strict_types=1);

namespace OCA\Cloudink\Reminder;

/** The freely chosen "one day a year", stored as 'MM-DD' */
class Anniversary {
	public static function isValid(string $monthDay): bool {
		if (preg_match('/^\d{2}-\d{2}$/D', $monthDay) !== 1) {
			return false;
		}
		[$month, $day] = array_map('intval', explode('-', $monthDay));
		// a leap year, so that 29 February is allowed
		return checkdate($month, $day, 2028);
	}
}
