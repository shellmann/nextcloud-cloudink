<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Service\InvalidInputException;
use OCA\Cloudink\Service\LockService;
use OCA\Cloudink\Service\WrongPinException;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\PasswordConfirmationRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\IUserSession;

class LockController extends Controller {
	private ?string $userId;

	public function __construct(
		IRequest $request,
		IUserSession $userSession,
		private LockService $lock,
	) {
		parent::__construct(Application::APP_ID, $request);
		$this->userId = $userSession->getUser()?->getUID();
	}

	#[NoAdminRequired]
	public function show(): JSONResponse {
		return $this->run(fn (string $uid) => $this->lock->state($uid));
	}

	/** Set or change the PIN and after how long the page locks */
	#[NoAdminRequired]
	#[UserRateLimit(limit: 60, period: 3600)]
	public function update(?string $pin = null, ?string $current = null, ?int $after = null): JSONResponse {
		return $this->run(fn (string $uid) => $this->lock->save($uid, $pin, $current, $after));
	}

	/** POST keeps the PIN out of the web server's access log */
	#[NoAdminRequired]
	#[UserRateLimit(limit: 120, period: 3600)]
	public function unlock(?string $pin = null): JSONResponse {
		return $this->run(function (string $uid) use ($pin) {
			$this->lock->check($uid, $pin);
			return $this->lock->state($uid);
		});
	}

	/** Switch the lock off, knowing the PIN */
	#[NoAdminRequired]
	#[UserRateLimit(limit: 60, period: 3600)]
	public function destroy(?string $current = null): JSONResponse {
		return $this->run(function (string $uid) use ($current) {
			$this->lock->remove($uid, $current);
			return $this->lock->state($uid);
		});
	}

	/** A forgotten PIN: the Nextcloud password with this very request */
	#[NoAdminRequired]
	#[PasswordConfirmationRequired(strict: true)]
	#[UserRateLimit(limit: 10, period: 600)]
	public function reset(): JSONResponse {
		return $this->run(function (string $uid) {
			$this->lock->reset($uid);
			return $this->lock->state($uid);
		});
	}

	private function run(callable $fn): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		try {
			return new JSONResponse($fn($this->userId));
		} catch (InvalidInputException $e) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		} catch (WrongPinException $e) {
			return new JSONResponse(
				['error' => $e->getMessage(), 'wait' => $e->wait, 'left' => $e->left],
				$e->wait > 0 ? Http::STATUS_TOO_MANY_REQUESTS : Http::STATUS_FORBIDDEN,
			);
		}
	}
}
