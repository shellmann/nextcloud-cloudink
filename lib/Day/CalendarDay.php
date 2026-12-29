<?php

declare(strict_types=1);

namespace OCA\Cloudink\Day;

use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use OCP\Calendar\CalendarExportOptions;
use OCP\Calendar\ICalendar;
use OCP\Calendar\ICalendarExport;
use OCP\Calendar\ICalendarIsShared;
use OCP\Calendar\IManager;
use Psr\Log\LoggerInterface;
use Sabre\VObject\Component\VCalendar;

/**
 * The events of one day in the user's calendars.
 *
 * Nextcloud's search finds what may belong to the day. It gives every time as
 * a point in UTC, also one stored without a zone, which means the same on every
 * clock. So where a calendar can be exported (own and shared ones), the stored
 * event is read and worked out in the user's zone. Subscribed calendars and
 * those of other servers cannot: there such a time is taken as UTC.
 */
class CalendarDay {
	private const LIMIT = 30;
	/** MovieDB's calendar lists releases to come, not anything of the day */
	private const SKIPPED = ['moviedb-upcoming'];
	/** How many objects one export call reads while looking for one */
	private const PAGE = 100;

	public function __construct(
		private IManager $calendars,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * @return list<array{title: string, time: string|null}> all-day events first; time 'HH:MM'
	 */
	public function events(string $userId, string $date, DateTimeZone $zone): array {
		$start = new DateTimeImmutable($date . ' 00:00:00', $zone);
		$end = $start->modify('+1 day');
		$found = [];
		// Own and shared calendars, subscriptions and calendars of other servers
		foreach ($this->calendars->getCalendarsForPrincipal('principals/users/' . $userId) as $calendar) {
			if (in_array($calendar->getUri(), self::SKIPPED, true) || $calendar->isDeleted()) {
				continue;
			}
			try {
				$found = array_merge($found, $this->of($calendar, $start, $end));
			} catch (\Exception $e) {
				// One unreadable calendar must not hide the others
				$this->logger->info('Cloudink: unreadable calendar', ['exception' => $e]);
			}
		}
		usort($found, static fn (array $a, array $b) => [$a['time'] ?? '', $a['title']] <=> [$b['time'] ?? '', $b['title']]);
		return array_slice($found, 0, self::LIMIT);
	}

	/** @return list<array{title: string, time: string|null}> */
	private function of(ICalendar $calendar, DateTimeImmutable $start, DateTimeImmutable $end): array {
		// A day wider, for all-day events and times without a zone
		$from = $start->modify('-1 day');
		$to = $end->modify('+1 day');
		// Lists each occurrence of a recurring event, and no private events of others
		$objects = $calendar->search('', [], ['timerange' => ['start' => $from, 'end' => $to], 'types' => ['VEVENT']]);
		// In a calendar somebody else shared, private events stay private
		$shared = $calendar instanceof ICalendarIsShared && $calendar->isShared();
		$found = [];
		foreach ($objects as $object) {
			try {
				$stored = $calendar instanceof ICalendarExport ? self::stored($calendar, (string)($object['uid'] ?? '')) : null;
				$events = $stored === null
					? self::fromSearch($object['objects'], $start->getTimezone())
					: self::fromStored($stored->expand($from, $to, $start->getTimezone()), $start->getTimezone(), $shared);
				foreach ($events as [$begins, $ends, $allDay, $title]) {
					// The end is exclusive; an event without a length counts at its start
					if ($begins >= $end || ($ends <= $start && !($begins == $ends && $begins >= $start))) {
						continue;
					}
					$title = trim($title);
					if ($title !== '') {
						$found[] = [
							'title' => mb_substr($title, 0, 200),
							'time' => $allDay || $begins < $start ? null : $begins->setTimezone($start->getTimezone())->format('H:i'),
						];
					}
				}
			} catch (\Exception $e) {
				$this->logger->info('Cloudink: unreadable calendar object', ['exception' => $e]);
			}
		}
		return $found;
	}

	/**
	 * The export goes through a calendar by uid and cannot be asked for one
	 * object. So it is started right before the wanted one and continued, part
	 * by part, until that one comes: any number of uids can lie in between.
	 */
	private static function stored(ICalendarExport $calendar, string $uid): ?VCalendar {
		if ($uid === '') {
			return null;
		}
		$options = new CalendarExportOptions();
		$options->setRangeCount(self::PAGE);
		$after = mb_substr($uid, 0, -1);
		do {
			$options->setRangeStart($after);
			$last = null;
			foreach ($calendar->export($options) as $object) {
				$last = self::uid($object);
				if ($last === $uid) {
					return $object;
				}
			}
			// The end is reached when a part brings nothing new
			$more = $last !== null && $last !== $after;
			$after = $last;
		} while ($more);
		return null;
	}

	private static function uid(VCalendar $object): ?string {
		foreach ($object->getComponents() as $component) {
			if (isset($component->UID)) {
				return (string)$component->UID;
			}
		}
		return null;
	}

	/**
	 * @return iterable<array{DateTimeImmutable, DateTimeImmutable, bool, string}> start, end, all day, title
	 */
	private static function fromStored(VCalendar $calendar, DateTimeZone $zone, bool $shared): iterable {
		foreach ($calendar->select('VEVENT') as $event) {
			if (strtoupper((string)$event->STATUS) === 'CANCELLED'
				|| ($shared && !in_array(strtoupper((string)$event->CLASS), ['', 'PUBLIC'], true))
				|| !isset($event->DTSTART)) {
				continue;
			}
			yield self::times(
				$event->DTSTART->getDateTime($zone),
				isset($event->DTEND) ? $event->DTEND->getDateTime($zone) : null,
				isset($event->DURATION) ? (string)$event->DURATION : null,
				!$event->DTSTART->hasTime(),
				(string)$event->SUMMARY,
			);
		}
	}

	/**
	 * Each property of a found event is a pair of value and parameters.
	 *
	 * @return iterable<array{DateTimeImmutable, DateTimeImmutable, bool, string}> start, end, all day, title
	 */
	private static function fromSearch(array $events, DateTimeZone $zone): iterable {
		foreach ($events as $event) {
			[$begins, $parameters] = $event['DTSTART'] ?? [null, []];
			if (!$begins instanceof DateTimeInterface || strtoupper((string)($event['STATUS'][0] ?? '')) === 'CANCELLED') {
				continue;
			}
			$allDay = strtoupper((string)($parameters['VALUE'] ?? '')) === 'DATE';
			$ends = $event['DTEND'][0] ?? null;
			// A date without a time means that day wherever the user is
			$here = static fn (DateTimeInterface $time) => $allDay
				? new DateTimeImmutable($time->format('Y-m-d'), $zone)
				: DateTimeImmutable::createFromInterface($time);
			yield self::times(
				$here($begins),
				$ends instanceof DateTimeInterface ? $here($ends) : null,
				isset($event['DURATION'][0]) ? (string)$event['DURATION'][0] : null,
				$allDay,
				(string)($event['SUMMARY'][0] ?? ''),
			);
		}
	}

	/** @return array{DateTimeImmutable, DateTimeImmutable, bool, string} */
	private static function times(DateTimeInterface $begins, ?DateTimeInterface $ends, ?string $duration, bool $allDay, string $title): array {
		$begins = DateTimeImmutable::createFromInterface($begins);
		$ends = match (true) {
			$ends !== null => DateTimeImmutable::createFromInterface($ends),
			$duration !== null => $begins->add(new \DateInterval(ltrim($duration, '+'))),
			$allDay => $begins->modify('+1 day'),
			default => $begins,
		};
		return [$begins, $ends, $allDay, $title];
	}
}
