<?php

declare(strict_types=1);

namespace OCA\Cloudink\Reminder;

/**
 * When the daily reminder is due. Pure functions, times in the user's time zone.
 */
class Schedule {
	/** A reminder that could not be sent in time is dropped after this */
	private const LATEST_HOURS = 6;

	public static function isValidTime(string $time): bool {
		return preg_match('/^([01]\d|2[0-3]):[0-5]\d$/D', $time) === 1;
	}

	/**
	 * The last time the reminder was scheduled, at or before now.
	 */
	public static function lastSlot(\DateTimeImmutable $now, string $time): \DateTimeImmutable {
		[$hour, $minute] = array_map('intval', explode(':', $time));
		$slot = $now->setTime($hour, $minute);
		return $slot > $now ? $slot->modify('-1 day') : $slot;
	}

	/**
	 * Day to remind for, or null when there is nothing to send now.
	 *
	 * @param string $doneDay latest day already handled ('' for none)
	 */
	public static function dueDay(\DateTimeImmutable $now, string $time, string $doneDay): ?string {
		$slot = self::lastSlot($now, $time);
		$day = $slot->format('Y-m-d');
		if ($day <= $doneDay) {
			return null;
		}
		$late = $now->getTimestamp() - $slot->getTimestamp();
		return $late < self::LATEST_HOURS * 3600 ? $day : null;
	}
}
