<?php

declare(strict_types=1);

namespace OCA\Cloudink\Day;

use DateTimeImmutable;
use DateTimeZone;
use OCA\DAV\CalDAV\CalDavBackend;
use Psr\Log\LoggerInterface;
use Sabre\VObject\Reader;

/**
 * The events of one day in the user's calendars.
 *
 * Nextcloud's public calendar search does not resolve recurring events, so this
 * uses the CalDAV backend and lets the calendar library expand them.
 */
class CalendarDay {
	private const LIMIT = 30;
	/** MovieDB's calendar lists releases to come, not anything of the day */
	private const SKIPPED = ['moviedb-upcoming'];

	public function __construct(
		private CalDavBackend $backend,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * @return list<array{title: string, time: string|null}> all-day events first; time 'HH:MM'
	 */
	public function events(string $userId, string $date, DateTimeZone $zone): array {
		$principal = 'principals/users/' . $userId;
		$start = new DateTimeImmutable($date . ' 00:00:00', $zone);
		$end = $start->modify('+1 day');
		$found = [];
		foreach ($this->calendars($principal) as [$id, $type, $shared]) {
			$uris = $this->backend->calendarQuery($id, self::filter($start, $end), $type);
			if ($uris === []) {
				continue;
			}
			foreach ($this->backend->getMultipleCalendarObjects($id, $uris, $type) as $object) {
				try {
					$found = array_merge($found, self::occurrences((string)$object['calendardata'], $start, $end, $shared));
				} catch (\Exception $e) {
					$this->logger->info('Cloudink: unreadable calendar object', ['exception' => $e]);
				}
			}
		}
		usort($found, static fn (array $a, array $b) => [$a['time'] ?? '', $a['title']] <=> [$b['time'] ?? '', $b['title']]);
		return array_slice($found, 0, self::LIMIT);
	}

	/**
	 * Everything the Calendar app shows: own and shared calendars, subscriptions
	 * and calendars shared from other servers. The backend keeps them apart.
	 *
	 * @return iterable<array{int, int, bool}> id, the backend's type, and whether private events stay hidden
	 */
	private function calendars(string $principal): iterable {
		foreach ($this->backend->getCalendarsForUser($principal) as $calendar) {
			if (in_array($calendar['uri'], self::SKIPPED, true) || !empty($calendar['{http://nextcloud.com/ns}deleted-at'])) {
				continue;
			}
			// In a calendar somebody else shared, private events stay private
			$shared = ($calendar['{http://owncloud.org/ns}owner-principal'] ?? $principal) !== $principal;
			yield [(int)$calendar['id'], CalDavBackend::CALENDAR_TYPE_CALENDAR, $shared];
		}
		foreach ($this->backend->getSubscriptionsForUser($principal) as $subscription) {
			yield [(int)$subscription['id'], CalDavBackend::CALENDAR_TYPE_SUBSCRIPTION, false];
		}
		foreach ($this->backend->getFederatedCalendarsForUser($principal) as $calendar) {
			yield [(int)$calendar['id'], CalDavBackend::CALENDAR_TYPE_FEDERATED, true];
		}
	}

	private static function filter(DateTimeImmutable $start, DateTimeImmutable $end): array {
		$utc = new DateTimeZone('UTC');
		return [
			'name' => 'VCALENDAR',
			'comp-filters' => [[
				'name' => 'VEVENT',
				'comp-filters' => [],
				'prop-filters' => [],
				'is-not-defined' => false,
				// A day wider, for all-day events, which have no time zone
				'time-range' => [
					'start' => $start->modify('-1 day')->setTimezone($utc),
					'end' => $end->modify('+1 day')->setTimezone($utc),
				],
			]],
			'prop-filters' => [],
			'is-not-defined' => false,
			'time-range' => null,
		];
	}

	/**
	 * @return list<array{title: string, time: string|null}>
	 */
	private static function occurrences(string $data, DateTimeImmutable $start, DateTimeImmutable $end, bool $shared): array {
		$zone = $start->getTimezone();
		$calendar = Reader::read($data)->expand($start->modify('-1 day'), $end->modify('+1 day'), $zone);
		$found = [];
		foreach ($calendar->select('VEVENT') as $event) {
			if (strtoupper((string)$event->STATUS) === 'CANCELLED'
				|| ($shared && !in_array(strtoupper((string)$event->CLASS), ['', 'PUBLIC'], true))
				|| !isset($event->DTSTART)) {
				continue;
			}
			$allDay = !$event->DTSTART->hasTime();
			$from = DateTimeImmutable::createFromInterface($event->DTSTART->getDateTime($zone));
			if (isset($event->DTEND)) {
				$to = DateTimeImmutable::createFromInterface($event->DTEND->getDateTime($zone));
			} elseif (isset($event->DURATION)) {
				$to = $from->add($event->DURATION->getDateInterval());
			} else {
				$to = $allDay ? $from->modify('+1 day') : $from;
			}
			// The end is exclusive; an event without a length counts at its start
			if ($from >= $end || ($to <= $start && !($from == $to && $from >= $start))) {
				continue;
			}
			$title = trim((string)$event->SUMMARY);
			if ($title !== '') {
				$found[] = [
					'title' => mb_substr($title, 0, 200),
					'time' => $allDay || $from < $start ? null : $from->setTimezone($zone)->format('H:i'),
				];
			}
		}
		return $found;
	}
}
