<?php

declare(strict_types=1);

namespace OCA\Cloudink\Day;

use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use OCP\Calendar\ICalendar;
use OCP\Calendar\IManager;
use Psr\Log\LoggerInterface;

/**
 * The events of one day in the user's calendars.
 *
 * Searching with a time range makes Nextcloud list every occurrence of a
 * recurring event, and leave out private events of calendars others share.
 * It reads a time that names no zone as UTC, though such a time is meant to be
 * the same on every clock; calendar apps usually name one.
 */
class CalendarDay {
	private const LIMIT = 30;
	/** MovieDB's calendar lists releases to come, not anything of the day */
	private const SKIPPED = ['moviedb-upcoming'];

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
		$options = [
			// A day wider, for all-day events, which have no time zone
			'timerange' => ['start' => $start->modify('-1 day'), 'end' => $end->modify('+1 day')],
			'types' => ['VEVENT'],
		];
		$found = [];
		// Own and shared calendars, subscriptions and calendars of other servers
		foreach ($this->calendars->getCalendarsForPrincipal('principals/users/' . $userId) as $calendar) {
			if (in_array($calendar->getUri(), self::SKIPPED, true) || $calendar->isDeleted()) {
				continue;
			}
			try {
				$found = array_merge($found, self::occurrences($calendar, $options, $start, $end));
			} catch (\Exception $e) {
				// One unreadable calendar must not hide the others
				$this->logger->info('Cloudink: unreadable calendar', ['exception' => $e]);
			}
		}
		usort($found, static fn (array $a, array $b) => [$a['time'] ?? '', $a['title']] <=> [$b['time'] ?? '', $b['title']]);
		return array_slice($found, 0, self::LIMIT);
	}

	/**
	 * Each property of a found event is a pair of value and parameters.
	 *
	 * @return list<array{title: string, time: string|null}>
	 */
	private static function occurrences(ICalendar $calendar, array $options, DateTimeImmutable $start, DateTimeImmutable $end): array {
		$zone = $start->getTimezone();
		$found = [];
		foreach ($calendar->search('', [], $options) as $object) {
			foreach ($object['objects'] as $event) {
				[$from, $parameters] = $event['DTSTART'] ?? [null, []];
				if (!$from instanceof DateTimeInterface
					|| strtoupper((string)($event['STATUS'][0] ?? '')) === 'CANCELLED') {
					continue;
				}
				$allDay = strtoupper((string)($parameters['VALUE'] ?? '')) === 'DATE';
				// A date without a time means that day wherever the user is
				$from = $allDay ? new DateTimeImmutable($from->format('Y-m-d'), $zone) : DateTimeImmutable::createFromInterface($from);
				$to = $event['DTEND'][0] ?? null;
				if ($to instanceof DateTimeInterface) {
					$to = $allDay ? new DateTimeImmutable($to->format('Y-m-d'), $zone) : DateTimeImmutable::createFromInterface($to);
				} elseif (isset($event['DURATION'][0])) {
					$to = $from->add(new \DateInterval(ltrim((string)$event['DURATION'][0], '+')));
				} else {
					$to = $allDay ? $from->modify('+1 day') : $from;
				}
				// The end is exclusive; an event without a length counts at its start
				if ($from >= $end || ($to <= $start && !($from == $to && $from >= $start))) {
					continue;
				}
				$title = trim((string)($event['SUMMARY'][0] ?? ''));
				if ($title !== '') {
					$found[] = [
						'title' => mb_substr($title, 0, 200),
						'time' => $allDay || $from < $start ? null : $from->setTimezone($zone)->format('H:i'),
					];
				}
			}
		}
		return $found;
	}
}
