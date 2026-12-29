<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Db\EntryMapper;
use OCP\Config\IUserConfig;

/** Whether the welcome tour opens by itself */
class TourService {
	private const KEY = 'tour_seen';

	public function __construct(
		private IUserConfig $config,
		private EntryMapper $entries,
	) {
	}

	/**
	 * Only for somebody new: not closed before, and nothing written yet. Who
	 * used Cloudink before there was a tour is not stopped by it.
	 */
	public function isDue(string $userId): bool {
		return !$this->config->getValueBool($userId, Application::APP_ID, self::KEY)
			&& $this->entries->countByUser($userId) === 0;
	}

	public function seen(string $userId): void {
		$this->config->setValueBool($userId, Application::APP_ID, self::KEY, true);
	}
}
