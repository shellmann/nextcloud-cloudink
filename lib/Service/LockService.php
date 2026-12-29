<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Db\UserLock;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\Security\IHasher;

/**
 * A PIN that keeps curious eyes off the page. It encrypts nothing and protects
 * no data: the page asks for it, the rest of the server does not.
 *
 * Only a hash of it is stored, and the server counts the attempts, so that
 * clearing the browser does not give new ones.
 */
class LockService {
	/** Minutes without input after which the page locks */
	public const AFTER_CHOICES = [1, 5, 15, 30, 60];
	public const DEFAULT_AFTER = 5;
	public const ATTEMPTS = 5;
	/** Seconds to wait after the first, second, third … round of wrong ones */
	private const WAITS = [60, 300, 900, 3600];

	public function __construct(
		private IUserConfig $config,
		private IHasher $hasher,
		private ITimeFactory $time,
		private UserLock $lock,
	) {
	}

	/** A PIN is four to twelve digits */
	public static function isPin(mixed $pin): bool {
		return is_string($pin) && preg_match('/^\d{4,12}$/D', $pin) === 1;
	}

	/** Seconds to wait after this many wrong PINs in a row */
	public static function waitAfter(int $failures): int {
		if ($failures === 0 || $failures % self::ATTEMPTS !== 0) {
			return 0;
		}
		return self::WAITS[min(intdiv($failures, self::ATTEMPTS), count(self::WAITS)) - 1];
	}

	/** @return array{enabled: bool, after: int} */
	public function state(string $userId): array {
		return [
			'enabled' => $this->hash($userId) !== '',
			'after' => $this->config->getValueInt($userId, Application::APP_ID, 'lock_after', self::DEFAULT_AFTER),
		];
	}

	/**
	 * Set a PIN, or change it or the minutes. Once there is one, only who knows
	 * it may do that.
	 *
	 * @param ?string $pin null keeps the one there is
	 * @return array{enabled: bool, after: int}
	 * @throws WrongPinException
	 * @throws InvalidInputException
	 */
	public function save(string $userId, ?string $pin, ?string $current, ?int $after): array {
		if ($pin !== null && !self::isPin($pin)) {
			throw new InvalidInputException('a PIN has four to twelve digits');
		}
		if ($after !== null && !in_array($after, self::AFTER_CHOICES, true)) {
			throw new InvalidInputException('invalid time');
		}
		if ($this->state($userId)['enabled']) {
			$this->check($userId, $current);
		} elseif ($pin === null) {
			throw new InvalidInputException('set a PIN first');
		} else {
			// Left over where an administrator removed the PIN by hand
			$this->forgetAttempts($userId);
		}
		if ($pin !== null) {
			$this->config->setValueString($userId, Application::APP_ID, 'lock_pin', $this->hasher->hash($pin), true, IUserConfig::FLAG_SENSITIVE);
		}
		if ($after !== null) {
			$this->config->setValueInt($userId, Application::APP_ID, 'lock_after', $after);
		}
		return $this->state($userId);
	}

	/**
	 * Count an attempt. One at a time for each user, so that many at once do not
	 * get more of them.
	 *
	 * @throws WrongPinException
	 */
	public function check(string $userId, ?string $pin): void {
		// Thrown outside: inside, the count would be rolled back with it
		$wrong = $this->lock->run($userId, function () use ($userId, $pin): ?WrongPinException {
			$this->config->clearCache($userId);
			$hash = $this->hash($userId);
			if ($hash === '') {
				return null;
			}
			$now = $this->time->getTime();
			$failures = $this->config->getValueInt($userId, Application::APP_ID, 'lock_failures');
			$until = $this->config->getValueInt($userId, Application::APP_ID, 'lock_until');
			if ($until > $now) {
				return new WrongPinException($until - $now, 0);
			}
			if (self::isPin($pin) && $this->hasher->verify($pin, $hash)) {
				$this->forgetAttempts($userId);
				return null;
			}
			$failures++;
			$wait = self::waitAfter($failures);
			$this->config->setValueInt($userId, Application::APP_ID, 'lock_failures', $failures);
			$this->config->setValueInt($userId, Application::APP_ID, 'lock_until', $wait === 0 ? 0 : $now + $wait);
			return new WrongPinException($wait, $wait === 0 ? self::ATTEMPTS - $failures % self::ATTEMPTS : 0);
		});
		if ($wrong !== null) {
			throw $wrong;
		}
	}

	/** @throws WrongPinException */
	public function remove(string $userId, ?string $current): void {
		$this->check($userId, $current);
		$this->reset($userId);
	}

	/** Without the PIN: only after the Nextcloud password was confirmed */
	public function reset(string $userId): void {
		$this->config->deleteUserConfig($userId, Application::APP_ID, 'lock_pin');
		$this->config->deleteUserConfig($userId, Application::APP_ID, 'lock_after');
		$this->forgetAttempts($userId);
	}

	private function forgetAttempts(string $userId): void {
		$this->config->deleteUserConfig($userId, Application::APP_ID, 'lock_failures');
		$this->config->deleteUserConfig($userId, Application::APP_ID, 'lock_until');
	}

	private function hash(string $userId): string {
		return $this->config->getValueString($userId, Application::APP_ID, 'lock_pin', '', true);
	}
}
