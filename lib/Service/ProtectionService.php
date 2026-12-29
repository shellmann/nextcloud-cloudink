<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\AppInfo\Application;
use OCP\Encryption\IManager;
use OCP\IAppConfig;

/**
 * What can be said about how the data is protected on the server. Cloudink can
 * only ask Nextcloud whether its file encryption is on. Everything below that
 * is what the administrator says, if anything:
 *
 *   occ config:app:set cloudink protection_disk --value=encrypted
 *   occ config:app:set cloudink protection_database --value=not-encrypted
 *   occ config:app:set cloudink protection_backups --value=encrypted
 */
class ProtectionService {
	public const AREAS = ['disk', 'database', 'backups'];

	public function __construct(
		private IAppConfig $config,
		private IManager $encryption,
	) {
	}

	/** @return array{fileEncryption: bool, declared: array<string, 'encrypted'|'not-encrypted'|'unknown'>} */
	public function state(): array {
		$declared = [];
		foreach (self::AREAS as $area) {
			$declared[$area] = self::declared($this->config->getValueString(Application::APP_ID, 'protection_' . $area, ''));
		}
		return ['fileEncryption' => $this->encryption->isEnabled(), 'declared' => $declared];
	}

	/**
	 * Only the two exact words count: anything else stays unknown, so that a
	 * typing error never reads as protection.
	 *
	 * @return 'encrypted'|'not-encrypted'|'unknown'
	 */
	public static function declared(string $value): string {
		$value = trim($value);
		return $value === 'encrypted' || $value === 'not-encrypted' ? $value : 'unknown';
	}
}
