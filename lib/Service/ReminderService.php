<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Db\EntryMapper;
use OCA\Cloudink\Reminder\Schedule;
use OCP\App\IAppManager;
use OCP\IUserManager;
use OCP\Notification\IManager;
use Psr\Log\LoggerInterface;

class ReminderService {
	public function __construct(
		private SettingsService $settings,
		private EntryMapper $mapper,
		private IManager $notifications,
		private IUserManager $userManager,
		private IAppManager $appManager,
		private LoggerInterface $logger,
	) {
	}

	/** Send all reminders that are due now */
	public function sendDue(): void {
		foreach ($this->settings->usersWithReminder() as $userId) {
			try {
				$this->remind((string)$userId);
			} catch (\Throwable $e) {
				$this->logger->error('Cloudink: reminder failed', ['exception' => $e, 'userId' => $userId]);
			}
		}
	}

	private function remind(string $userId): void {
		$user = $this->userManager->get($userId);
		if ($user === null || !$user->isEnabled() || !$this->appManager->isEnabledForUser(Application::APP_ID, $user)) {
			return;
		}
		$now = $this->settings->now($userId);
		$time = $this->settings->get($userId)['reminderTime'];
		$day = Schedule::dueDay($now, $time, $this->settings->doneDay($userId));
		if ($day === null) {
			return;
		}
		$this->settings->setDoneDay($userId, $day);
		if ($this->mapper->findByDate($userId, $day) !== null) {
			return;
		}
		// Only the newest reminder stays
		$this->dismiss($userId);
		$notification = $this->notifications->createNotification();
		$notification->setApp(Application::APP_ID)
			->setUser($userId)
			->setDateTime(\DateTime::createFromImmutable($now))
			->setObject('reminder', $day)
			->setSubject('reminder');
		$this->notifications->notify($notification);
	}

	/**
	 * Remove the reminder for one day, e.g. once something has been written,
	 * or all of them.
	 */
	public function dismiss(string $userId, ?string $day = null): void {
		$notification = $this->notifications->createNotification();
		$notification->setApp(Application::APP_ID)->setUser($userId);
		if ($day !== null) {
			$notification->setObject('reminder', $day);
		}
		$this->notifications->markProcessed($notification);
	}
}
