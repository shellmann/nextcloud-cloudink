<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Service\InvalidInputException;
use OCA\Cloudink\Service\JournalService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\IUserSession;

class JournalController extends Controller {
	private ?string $userId;

	public function __construct(
		IRequest $request,
		IUserSession $userSession,
		private JournalService $journal,
	) {
		parent::__construct(Application::APP_ID, $request);
		$this->userId = $userSession->getUser()?->getUID();
	}

	/**
	 * A page of days with their photos, newest first. Without $folder only the
	 * attached ones, for a client that gets the others from Memories.
	 */
	#[NoAdminRequired]
	public function index(string $before = '', int $limit = 30, bool $folder = true): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		try {
			return new JSONResponse($this->journal->page($this->userId, $before, $limit, $folder));
		} catch (InvalidInputException $e) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		}
	}

	/** Certain days with their photos; $dates are separated by commas */
	#[NoAdminRequired]
	public function days(string $dates = '', bool $folder = true): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		try {
			$dates = $dates === '' ? [] : explode(',', $dates);
			return new JSONResponse($this->journal->days($this->userId, $dates, $folder));
		} catch (InvalidInputException $e) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		}
	}
}
