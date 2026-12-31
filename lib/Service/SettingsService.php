<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Db\UserLock;
use OCA\Cloudink\Reminder\Anniversary;
use OCA\Cloudink\Reminder\Schedule;
use OCP\App\IAppManager;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\IDateTimeZone;
use OCP\IUserManager;

class SettingsService {
	public const DEFAULT_REMINDER_TIME = '20:00';
	/** Christa Wolf wrote down every 27 September from 1960 to 2000 */
	public const DEFAULT_ANNIVERSARY = '09-27';
	public const DEFAULT_ATTACHMENT_FOLDER = 'Cloudink';
	private const MAX_FORMER_FOLDERS = 20;

	/**
	 * Switches and their state for a new user. Everything that would ask an
	 * outside service (weather, map) starts switched off.
	 */
	private const SWITCHES = [
		'mood' => true,
		'statistics' => true,
		'askActivities' => true,
		'events' => true,
		'movies' => true,
		'memories' => true,
		'places' => false,
		'weather' => false,
		'map' => false,
	];

	public function __construct(
		private IUserConfig $config,
		private IDateTimeZone $dateTimeZone,
		private ITimeFactory $timeFactory,
		private PhotoService $photos,
		private IAppManager $appManager,
		private IUserManager $userManager,
		private UserLock $lock,
		private ServiceAddresses $addresses,
	) {
	}

	public function get(string $userId): array {
		$settings = [
			'reminder' => $this->config->getValueBool($userId, Application::APP_ID, 'reminder'),
			'reminderTime' => $this->config->getValueString($userId, Application::APP_ID, 'reminder_time', self::DEFAULT_REMINDER_TIME),
			'anniversary' => $this->config->getValueString($userId, Application::APP_ID, 'anniversary', self::DEFAULT_ANNIVERSARY),
			'photoFolder' => $this->config->getValueString($userId, Application::APP_ID, 'photo_folder'),
			'attachmentFolder' => $this->config->getValueString($userId, Application::APP_ID, 'attachment_folder', self::DEFAULT_ATTACHMENT_FOLDER),
			// Files stay where they were put, so these are still searched
			'formerAttachmentFolders' => $this->config->getValueArray($userId, Application::APP_ID, 'attachment_former'),
			'activities' => $this->config->getValueArray($userId, Application::APP_ID, 'activities', Lists::defaultActivities()),
			'templates' => $this->config->getValueArray($userId, Application::APP_ID, 'templates'),
			'dailyQuestions' => $this->config->getValueArray($userId, Application::APP_ID, 'daily_questions'),
			'movieDbAvailable' => $this->movieDbAvailable($userId),
			'calendarAvailable' => $this->appAvailable($userId, 'calendar'),
			'memoriesAvailable' => $this->appAvailable($userId, 'memories'),
		];
		foreach (self::SWITCHES as $key => $default) {
			$settings[$key] = $this->config->getValueBool($userId, Application::APP_ID, self::configKey($key), $default);
		}
		return self::withConsent(
			self::withinPlaces($settings),
			$this->config->getValueString($userId, Application::APP_ID, 'map_consent'),
			$this->addresses->recipients(),
		);
	}

	/**
	 * The map stays on only for the services somebody agreed to: when the
	 * administrator names others, it is off until agreed to again.
	 *
	 * @param array<string, mixed> $settings with 'map' as stored
	 * @param string $consent the recipients agreed to, '' from before this was noted
	 * @param string $recipients who is asked now, '' when an address is not valid
	 * @return array<string, mixed> with 'mapAvailable', 'mapChanged' and 'mapServices'
	 */
	public static function withConsent(array $settings, string $consent, string $recipients): array {
		$agreed = ServiceAddresses::agreed($consent, $recipients);
		$settings['mapAvailable'] = $recipients !== '';
		$settings['mapServices'] = $recipients;
		$settings['mapChanged'] = $settings['map'] && $settings['mapAvailable'] && !$agreed;
		$settings['map'] = $settings['map'] && $agreed;
		return $settings;
	}

	/**
	 * Weather and map are part of the places: without those they are off, so
	 * that no position is sent anywhere.
	 *
	 * @param array<string, mixed> $settings with 'places', 'weather' and 'map'
	 */
	public static function withinPlaces(array $settings): array {
		$settings['weather'] = $settings['places'] && $settings['weather'];
		$settings['map'] = $settings['places'] && $settings['map'];
		return $settings;
	}

	public function movieDbAvailable(string $userId): bool {
		return $this->appAvailable($userId, 'moviedb');
	}

	private function appAvailable(string $userId, string $app): bool {
		$user = $this->userManager->get($userId);
		return $user !== null && $this->appManager->isEnabledForUser($app, $user);
	}

	/**
	 * Store the settings that are given; the others stay as they are.
	 *
	 * @param array<string, mixed> $change may hold under 'base' the activities
	 * and templates it started from: then only what differs from those is
	 * changed. Without it such a list is taken as it is.
	 */
	public function save(string $userId, array $change): array {
		// Reading a list and writing it back must not overlap with another save
		return $this->locked($userId, fn () => $this->store($userId, $change));
	}

	/**
	 * Add the imported activities and prompts that are not there yet. What is
	 * there is not touched, also when it arrived a moment ago: the list is read
	 * and written without another save in between.
	 *
	 * @param array<string, mixed> $imported
	 * @return array{activities: int, templates: int, completedTemplates: int, dailyQuestions: int} how
	 * many were new, and how many built-in templates got texts
	 */
	public function addToLists(string $userId, array $imported): array {
		return $this->locked($userId, function () use ($userId, $imported) {
			$added = [];
			foreach (Lists::withImported($this->get($userId), $imported) as $key => $new) {
				if ($new['added'] > 0 || ($new['completed'] ?? 0) > 0) {
					$this->config->setValueArray($userId, Application::APP_ID, self::configKey($key), $new['list']);
				}
				$added[$key] = $new['added'];
				if (isset($new['completed'])) {
					$added['completedTemplates'] = $new['completed'];
				}
			}
			return $added;
		});
	}

	/** One after the other for each user */
	private function locked(string $userId, \Closure $run): array {
		return $this->lock->run($userId, function () use ($userId, $run) {
			// What was read before the lock may be outdated by now
			$this->config->clearCache($userId);
			return $run();
		});
	}

	private function store(string $userId, array $change): array {
		$before = $this->get($userId);

		// Switching the places off withdraws weather and map too; switching them
		// on again does not bring those back
		if (!filter_var($change['places'] ?? $before['places'], FILTER_VALIDATE_BOOL)) {
			$change['weather'] = $change['map'] = false;
		} elseif (!$before['places']) {
			$change += ['weather' => false, 'map' => false];
		}

		// Check everything first, so that nothing is stored half
		$strings = [];
		if (isset($change['reminderTime'])) {
			if (!is_string($change['reminderTime']) || !Schedule::isValidTime($change['reminderTime'])) {
				throw new InvalidInputException('invalid time');
			}
			$strings['reminder_time'] = $change['reminderTime'];
		}
		if (isset($change['anniversary'])) {
			if (!is_string($change['anniversary']) || !Anniversary::isValid($change['anniversary'])) {
				throw new InvalidInputException('invalid day of the year');
			}
			$strings['anniversary'] = $change['anniversary'];
		}
		if (isset($change['photoFolder'])) {
			$folder = (string)$change['photoFolder'];
			// Only a new choice is checked: a folder that was removed later must
			// not block the other settings
			if ($folder !== '' && $folder !== $before['photoFolder'] && $this->photos->folder($userId, $folder) === null) {
				throw new InvalidInputException('folder not found');
			}
			$strings['photo_folder'] = $folder;
		}
		if (isset($change['attachmentFolder'])) {
			$strings['attachment_folder'] = Lists::folder($change['attachmentFolder']);
		}
		$arrays = [];
		if (isset($strings['attachment_folder']) && $strings['attachment_folder'] !== $before['attachmentFolder']) {
			$arrays['attachment_former'] = self::formerFolders(
				$before['formerAttachmentFolders'],
				$before['attachmentFolder'],
				$strings['attachment_folder'],
			);
		}
		foreach (['activities' => Lists::activities(...), 'templates' => Lists::templates(...)] as $key => $check) {
			if (!isset($change[$key])) {
				continue;
			}
			$list = $check($change[$key]);
			if (isset($change['base'][$key])) {
				$merge = $key === 'templates' ? Lists::mergeTemplates(...) : Lists::merge(...);
				$list = $check($merge($check($change['base'][$key]), $before[$key], $list));
			}
			$arrays[$key] = $list;
		}
		// Saved as a whole: it is edited as one text
		if (isset($change['dailyQuestions'])) {
			$arrays['daily_questions'] = Lists::dailyQuestions($change['dailyQuestions']);
		}

		foreach ($strings as $key => $value) {
			$this->config->setValueString($userId, Application::APP_ID, $key, $value);
		}
		foreach ($arrays as $key => $value) {
			$this->config->setValueArray($userId, Application::APP_ID, $key, $value);
		}
		// Switching the map on agrees to the services the page showed, never to
		// others that were named meanwhile
		if (isset($change['map']) && filter_var($change['map'], FILTER_VALIDATE_BOOL)) {
			$recipients = $this->addresses->recipients();
			if ($recipients !== '' && ($change['mapServices'] ?? null) === $recipients) {
				$this->config->setValueString($userId, Application::APP_ID, 'map_consent', $recipients);
			} else {
				unset($change['map']);
			}
		}
		foreach (array_keys(self::SWITCHES + ['reminder' => false]) as $key) {
			if (isset($change[$key])) {
				$this->config->setValueBool($userId, Application::APP_ID, self::configKey($key), filter_var($change[$key], FILTER_VALIDATE_BOOL));
			}
		}

		// Switching on, or moving the time, must not send a reminder for a time
		// that has already passed: the first one comes at the next occurrence.
		$after = $this->get($userId);
		if ($after['reminder'] && (!$before['reminder'] || $before['reminderTime'] !== $after['reminderTime'])) {
			$passed = Schedule::lastSlot($this->now($userId), $after['reminderTime'])->format('Y-m-d');
			$this->setDoneDay($userId, max($passed, $this->doneDay($userId)));
		}
		return $after;
	}

	/**
	 * The folders used before, newest first, without the current one.
	 *
	 * @param list<string> $former
	 * @return list<string>
	 */
	public static function formerFolders(array $former, string $old, string $new): array {
		$folders = array_values(array_diff(array_unique([$old, ...$former]), [$new]));
		return array_slice($folders, 0, self::MAX_FORMER_FOLDERS);
	}

	/**
	 * Where a day's attachments can be, the one for new files first.
	 *
	 * @return list<string>
	 */
	public function attachmentFolders(string $userId): array {
		$settings = $this->get($userId);
		return [$settings['attachmentFolder'], ...$settings['formerAttachmentFolders']];
	}

	/** 'askActivities' is stored as 'ask_activities' */
	private static function configKey(string $name): string {
		return strtolower((string)preg_replace('/[A-Z]/', '_$0', $name));
	}

	/** Now in the user's time zone */
	public function now(string $userId): \DateTimeImmutable {
		return $this->timeFactory->now()->setTimezone($this->dateTimeZone->getTimeZone(false, $userId));
	}

	public function timeZone(string $userId): \DateTimeZone {
		return $this->dateTimeZone->getTimeZone(false, $userId);
	}

	/** Latest day whose reminder has been handled */
	public function doneDay(string $userId): string {
		return $this->config->getValueString($userId, Application::APP_ID, 'reminder_done');
	}

	public function setDoneDay(string $userId, string $day): void {
		$this->config->setValueString($userId, Application::APP_ID, 'reminder_done', $day);
	}

	/**
	 * @return iterable<string> users who want a reminder
	 */
	public function usersWithReminder(): iterable {
		return $this->config->searchUsersByValueBool(Application::APP_ID, 'reminder', true);
	}
}
