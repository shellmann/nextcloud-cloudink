<?php

declare(strict_types=1);

namespace OCA\Cloudink\BackgroundJob;

use OCA\Cloudink\Service\ReminderService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;

class ReminderJob extends TimedJob {
	public function __construct(
		ITimeFactory $time,
		private ReminderService $reminders,
	) {
		parent::__construct($time);
		// As often as the server's cron runs (usually every 5 minutes)
		$this->setInterval(5 * 60);
	}

	protected function run($argument): void {
		$this->reminders->sendDue();
	}
}
