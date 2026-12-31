<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Service\InvalidInputException;
use OCA\Cloudink\Service\WhatsNewService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\IUserSession;

class WhatsNewController extends Controller {
	private ?string $userId;

	public function __construct(
		IRequest $request,
		IUserSession $userSession,
		private WhatsNewService $whatsNew,
	) {
		parent::__construct(Application::APP_ID, $request);
		$this->userId = $userSession->getUser()?->getUID();
	}

	/** "What's new" was closed: it does not come again for these versions */
	#[NoAdminRequired]
	public function seen(string $version = ''): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		try {
			$this->whatsNew->seen($this->userId, $version);
		} catch (InvalidInputException $e) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		}
		return new JSONResponse([]);
	}
}
