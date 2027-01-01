<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Db\EntryMapper;
use OCA\Cloudink\Db\UserLock;
use OCP\App\IAppManager;
use OCP\Config\IUserConfig;

/**
 * Which version somebody last read "What's new" for. The page shows the notes
 * of the versions after that one, once.
 */
class WhatsNewService {
	/** The last release without the dialog: who used it starts from here */
	public const BASELINE = '0.2.0';
	private const KEY = 'last_seen_version';

	public function __construct(
		private IUserConfig $config,
		private IAppManager $appManager,
		private EntryMapper $entries,
		private UserLock $lock,
	) {
	}

	/** @return array{current: string, lastSeen: string} */
	public function state(string $userId): array {
		$current = $this->appManager->getAppVersion(Application::APP_ID);
		$lastSeen = $this->config->getValueString($userId, Application::APP_ID, self::KEY);
		if ($lastSeen === '') {
			$lastSeen = $this->firstVisit($userId, $current);
		}
		return ['current' => $current, 'lastSeen' => $lastSeen];
	}

	/** Decided once, at the first visit: for somebody new nothing is news */
	private function firstVisit(string $userId, string $current): string {
		return $this->lock->run($userId, function () use ($userId, $current): string {
			// Another first visit, or its dialog, may have written meanwhile
			$this->config->clearCache($userId);
			$stored = $this->config->getValueString($userId, Application::APP_ID, self::KEY);
			if ($stored !== '') {
				return $stored;
			}
			$used = $this->config->getValueBool($userId, Application::APP_ID, 'tour_seen')
				|| $this->entries->countByUser($userId) > 0;
			$lastSeen = $used ? self::BASELINE : $current;
			$this->config->setValueString($userId, Application::APP_ID, self::KEY, $lastSeen);
			return $lastSeen;
		});
	}

	/** The notes up to `$version`, the one the page showed, were read */
	public function seen(string $userId, string $version): void {
		// Never beyond what is installed, or later notes would never show
		if (!preg_match('/^\d{1,4}\.\d{1,4}\.\d{1,4}$/D', $version)
			|| version_compare($version, $this->appManager->getAppVersion(Application::APP_ID), '>')) {
			throw new InvalidInputException('invalid version');
		}
		// A tab left open since before an update closes its dialog late: what
		// was read since then stays read. Locked, so that two at once cannot
		// undo that
		$this->lock->run($userId, function () use ($userId, $version): void {
			$this->config->clearCache($userId);
			$stored = $this->config->getValueString($userId, Application::APP_ID, self::KEY);
			if ($stored === '' || version_compare($version, $stored, '>')) {
				$this->config->setValueString($userId, Application::APP_ID, self::KEY, $version);
			}
		});
	}
}
