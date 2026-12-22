<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Service\ImportService;
use OCA\Cloudink\Service\InvalidInputException;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\IUserSession;

class ImportController extends Controller {
	private ?string $userId;

	public function __construct(
		IRequest $request,
		IUserSession $userSession,
		private ImportService $service,
	) {
		parent::__construct(Application::APP_ID, $request);
		$this->userId = $userSession->getUser()?->getUID();
	}

	/**
	 * A ZIP from the export. The mode 'preview' only says what is in it,
	 * 'skip' adds new days, 'append' also adds to days that exist.
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: 30, period: 3600)]
	public function create(string $mode = 'preview'): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		$file = $this->request->getUploadedFile('file');
		if (!is_array($file) || ($file['error'] ?? null) !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
			return new JSONResponse(['error' => 'upload failed'], Http::STATUS_BAD_REQUEST);
		}
		if ($file['size'] > ImportService::MAX_UPLOAD) {
			return new JSONResponse(['error' => 'file too large'], Http::STATUS_REQUEST_ENTITY_TOO_LARGE);
		}
		if (!in_array($mode, ['preview', 'skip', 'append'], true)) {
			return new JSONResponse(['error' => 'invalid mode'], Http::STATUS_BAD_REQUEST);
		}
		try {
			return new JSONResponse($mode === 'preview'
				? $this->service->preview($this->userId, $file['tmp_name'])
				: $this->service->run($this->userId, $file['tmp_name'], $mode === 'append'));
		} catch (InvalidInputException $e) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		}
	}
}
